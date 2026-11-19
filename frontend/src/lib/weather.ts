export interface WeatherLocation {
  source: 'manual' | 'current';
  accuracyMeters?: number;
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
  timezone?: string;
}

export interface WeatherData {
  location: WeatherLocation;
  temperature: number;
  feelsLike: number;
  minTemp: number;
  maxTemp: number;
  precipitation: number;
  rain: number;
  windSpeed: number;
  weatherCode: number;
  condition: string;
  isDay: boolean;
  fetchedAt: string;
}

interface GeocodingResponse {
  results?: Array<{
    name: string;
    latitude: number;
    longitude: number;
    country?: string;
    admin1?: string;
    timezone?: string;
  }>;
}

interface ReverseGeocodingResponse {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
  countryName?: string;
}

interface ForecastResponse {
  current?: {
    temperature_2m?: number;
    apparent_temperature?: number;
    precipitation?: number;
    rain?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    is_day?: number;
  };
  daily?: {
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_sum?: number[];
    rain_sum?: number[];
  };
}

export const DEFAULT_WEATHER_LOCATION: WeatherLocation = {
  source: 'manual',
  name: 'Tel Aviv',
  latitude: 32.0853,
  longitude: 34.7818,
  country: 'Israel',
  timezone: 'Asia/Jerusalem',
};

export const WEATHER_LOCATION_STORAGE_KEY = 'digital_closet_weather_location';

function isWeatherLocation(value: unknown): value is WeatherLocation {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WeatherLocation>;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.latitude === 'number' &&
    Number.isFinite(candidate.latitude) &&
    typeof candidate.longitude === 'number' &&
    Number.isFinite(candidate.longitude)
  );
}

export function loadWeatherLocation(): WeatherLocation {
  try {
    const stored = localStorage.getItem(WEATHER_LOCATION_STORAGE_KEY);
    if (!stored) return DEFAULT_WEATHER_LOCATION;
    const parsed = JSON.parse(stored) as unknown;
    if (!isWeatherLocation(parsed)) return DEFAULT_WEATHER_LOCATION;
    // Older named cities have no reliable indication of how they were chosen.
    // Preserve them as manual; the old coordinates-only label identifies current.
    return {
      ...parsed,
      source:
        parsed.source === 'manual' || parsed.source === 'current'
          ? parsed.source
          : parsed.name === 'Current location'
            ? 'current'
            : 'manual',
    };
  } catch {
    return DEFAULT_WEATHER_LOCATION;
  }
}

export function saveWeatherLocation(location: WeatherLocation): void {
  localStorage.setItem(WEATHER_LOCATION_STORAGE_KEY, JSON.stringify(location));
  window.dispatchEvent(new CustomEvent('weather-location-changed', { detail: location }));
}

const weatherCondition = (code: number): string => {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if ([45, 48].includes(code)) return 'Foggy';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Weather unavailable';
};

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8_000);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Weather request failed (${response.status}).`);
    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', abort);
  }
}

export async function searchWeatherLocations(
  query: string,
  signal?: AbortSignal,
): Promise<WeatherLocation[]> {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length < 2) return [];
  const params = new URLSearchParams({
    name: normalizedQuery,
    count: '5',
    language: 'en',
    format: 'json',
  });
  const data = await fetchJson<GeocodingResponse>(
    `https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`,
    signal,
  );
  return (data.results ?? []).map((result) => ({
    source: 'manual',
    name: result.name,
    latitude: result.latitude,
    longitude: result.longitude,
    country: result.country,
    admin1: result.admin1,
    timezone: result.timezone,
  }));
}

export async function reverseGeocodeWeatherLocation(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<WeatherLocation> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    localityLanguage: 'en',
  });
  const data = await fetchJson<ReverseGeocodingResponse>(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?${params.toString()}`,
    signal,
  );
  const name = [data.city, data.locality, data.principalSubdivision]
    .find((value) => typeof value === 'string' && value.trim())
    ?.trim();
  if (!name) throw new Error('Reverse geocoding did not return a locality.');

  return {
    source: 'current',
    name,
    latitude,
    longitude,
    country: data.countryName?.trim() || undefined,
  };
}

export async function fetchCurrentWeather(
  location: WeatherLocation,
  signal?: AbortSignal,
): Promise<WeatherData> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: [
      'temperature_2m',
      'apparent_temperature',
      'precipitation',
      'rain',
      'weather_code',
      'wind_speed_10m',
      'is_day',
    ].join(','),
    daily: ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum', 'rain_sum'].join(','),
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
    timezone: 'auto',
    forecast_days: '1',
  });
  const data = await fetchJson<ForecastResponse>(
    `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
    signal,
  );
  const current = data.current;
  const daily = data.daily;
  if (
    typeof current?.temperature_2m !== 'number' ||
    typeof current.apparent_temperature !== 'number' ||
    typeof current.weather_code !== 'number' ||
    typeof daily?.temperature_2m_max?.[0] !== 'number' ||
    typeof daily.temperature_2m_min?.[0] !== 'number'
  ) {
    throw new Error('Weather response was incomplete.');
  }

  return {
    location,
    temperature: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    minTemp: daily.temperature_2m_min[0],
    maxTemp: daily.temperature_2m_max[0],
    precipitation: current.precipitation ?? daily.precipitation_sum?.[0] ?? 0,
    rain: current.rain ?? daily.rain_sum?.[0] ?? 0,
    windSpeed: current.wind_speed_10m ?? 0,
    weatherCode: current.weather_code,
    condition: weatherCondition(current.weather_code),
    isDay: current.is_day !== 0,
    fetchedAt: new Date().toISOString(),
  };
}

// Both consumers refresh only saved current-location selections. Manual cities
// are authoritative, including when an older geolocation request is still pending.
export async function refreshWeatherLocation(
  signal?: AbortSignal,
  options: { requestPermission?: boolean } = {},
): Promise<WeatherLocation> {
  const saved = loadWeatherLocation();
  const log = (message: string, details?: unknown) => {
    if (import.meta.env.DEV) console.debug(`[Weather location] ${message}`, details ?? '');
  };
  const fallback = (reason: string, details?: unknown) => {
    log(`Using saved location: ${reason}`, { location: saved.name, details });
    return loadWeatherLocation();
  };
  if (saved.source === 'manual')
    return fallback('manual city is authoritative; geolocation not attempted');
  if (signal?.aborted) return saved;
  if (!navigator.geolocation) return fallback('geolocation unavailable; not attempted');
  try {
    if (!options.requestPermission) {
      if (!navigator.permissions) return fallback('permission status unavailable; not attempted');
      const permission = await navigator.permissions.query({ name: 'geolocation' });
      if (permission.state !== 'granted')
        return fallback(`permission ${permission.state}; not attempted`);
    }
    if (signal?.aborted) return saved;
    if (loadWeatherLocation().source === 'manual')
      return fallback('manual city selected during refresh');
    log('Attempting fresh high-accuracy geolocation');
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 0,
      });
    });
    if (signal?.aborted) return saved;
    const { latitude, longitude, accuracy } = position.coords;
    log('Position returned', { latitude, longitude, accuracyMeters: accuracy });
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 5_000) {
      return fallback('position accuracy is too poor', { accuracyMeters: accuracy });
    }
    const location = await reverseGeocodeWeatherLocation(latitude, longitude, signal);
    if (signal?.aborted) return saved;
    if (loadWeatherLocation().source === 'manual')
      return fallback('manual city selected during refresh');
    location.accuracyMeters = accuracy;
    try {
      saveWeatherLocation(location);
    } catch {
      /* Storage may be unavailable. */
    }
    log('Using fresh location; fallback not used', location);
    return location;
  } catch (error) {
    if (signal?.aborted) return saved;
    return fallback('live location refresh failed', error);
  }
}
