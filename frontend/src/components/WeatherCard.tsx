import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  Snowflake,
  Sun,
} from 'lucide-react';
import {
  fetchCurrentWeather,
  loadWeatherLocation,
  reverseGeocodeWeatherLocation,
  refreshWeatherLocation,
  saveWeatherLocation,
  searchWeatherLocations,
} from '../lib/weather';
import type { WeatherData, WeatherLocation } from '../lib/weather';

function WeatherIcon({ code, isDay }: { code: number; isDay: boolean }) {
  const iconClass = 'h-5 w-5 text-stone-500';
  if (code === 0) return <Sun className={iconClass} strokeWidth={1.3} />;
  if ([1, 2].includes(code)) return <CloudSun className={iconClass} strokeWidth={1.3} />;
  if (code === 3) return <Cloud className={iconClass} strokeWidth={1.3} />;
  if ([45, 48].includes(code)) return <CloudFog className={iconClass} strokeWidth={1.3} />;
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return <CloudRain className={iconClass} strokeWidth={1.3} />;
  }
  if ([71, 73, 75, 77, 85, 86].includes(code))
    return <Snowflake className={iconClass} strokeWidth={1.3} />;
  if ([95, 96, 99].includes(code))
    return <CloudLightning className={iconClass} strokeWidth={1.3} />;
  return isDay ? (
    <Sun className={iconClass} strokeWidth={1.3} />
  ) : (
    <Cloud className={iconClass} strokeWidth={1.3} />
  );
}

export function WeatherCard() {
  const [location, setLocation] = useState<WeatherLocation>(loadWeatherLocation);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [editingCity, setEditingCity] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<WeatherLocation[]>([]);
  const [locationNote, setLocationNote] = useState('');
  const automaticLocationRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    automaticLocationRequest.current = controller;
    const updateLocation = (event: Event) => {
      const next = (event as CustomEvent<WeatherLocation>).detail;
      setLocation((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    window.addEventListener('weather-location-changed', updateLocation);
    void refreshWeatherLocation(controller.signal).then((next) => {
      if (!controller.signal.aborted) {
        setLocation((current) =>
          JSON.stringify(current) === JSON.stringify(next) ? current : next,
        );
      }
    });
    return () => {
      controller.abort();
      automaticLocationRequest.current?.abort();
      window.removeEventListener('weather-location-changed', updateLocation);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setUnavailable(false);
    void fetchCurrentWeather(location, controller.signal)
      .then(setWeather)
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        console.warn('Weather is temporarily unavailable:', error);
        setUnavailable(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [location]);

  const searchCity = async (event: FormEvent) => {
    event.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setLocationNote('');
    try {
      const results = await searchWeatherLocations(query);
      setSearchResults(results);
      if (results.length === 0) setLocationNote('No matching city found.');
    } catch (error) {
      console.warn('City search is temporarily unavailable:', error);
      setLocationNote('City search unavailable.');
    } finally {
      setSearching(false);
    }
  };

  const selectLocation = (nextLocation: WeatherLocation) => {
    automaticLocationRequest.current?.abort();
    try {
      saveWeatherLocation(nextLocation);
    } catch (error) {
      console.warn('Could not persist the weather location:', error);
    }
    setLocation(nextLocation);
    setEditingCity(false);
    setQuery('');
    setSearchResults([]);
    setLocationNote('');
  };

  const useCurrentLocation = () => {
    automaticLocationRequest.current?.abort();
    if (!navigator.geolocation) {
      setLocationNote('Current location is unavailable.');
      return;
    }
    const controller = new AbortController();
    automaticLocationRequest.current = controller;
    setLocationNote('Locating...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (controller.signal.aborted) return;
        if (!Number.isFinite(position.coords.accuracy) || position.coords.accuracy > 5_000) {
          setLocationNote('');
          return;
        }
        const { latitude, longitude } = position.coords;
        setLocationNote('Finding your city...');
        void reverseGeocodeWeatherLocation(latitude, longitude, controller.signal)
          .then((next) => {
            if (!controller.signal.aborted)
              selectLocation({
                ...next,
                source: 'current',
                accuracyMeters: position.coords.accuracy,
              });
          })
          .catch((error) => {
            if (controller.signal.aborted) return;
            console.warn('Could not resolve the current city; using coordinates only:', error);
            selectLocation({
              source: 'current',
              name: 'Current location',
              latitude,
              longitude,
              accuracyMeters: position.coords.accuracy,
            });
          });
      },
      () => {
        if (!controller.signal.aborted) setLocationNote(`Using ${location.name}.`);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  };

  const displayLocation = [location.name, location.country].filter(Boolean).join(', ');

  return (
    <aside
      className="relative w-full border border-stone-100 bg-[#fffefa] px-4 py-3.5 sm:max-w-[330px]"
      aria-label="Local weather"
    >
      <div className="flex items-start justify-between gap-5">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => {
              setEditingCity((current) => !current);
              setSearchResults([]);
              setLocationNote('');
            }}
            className="flex max-w-full items-center gap-1.5 text-left text-[9px] uppercase tracking-[0.14em] text-stone-500 transition-colors hover:text-stone-800"
          >
            <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.4} />
            <span className="truncate">{displayLocation}</span>
          </button>

          {loading && !weather ? (
            <div className="mt-3 flex items-center gap-2 text-[10px] text-stone-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.4} />
              Loading weather
            </div>
          ) : unavailable && !weather ? (
            <p className="mt-3 text-[10px] text-stone-400">Weather unavailable</p>
          ) : weather ? (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-light tabular-nums text-stone-800">
                  {Math.round(weather.temperature)}°
                </span>
                <span className="text-[10px] text-stone-500">{weather.condition}</span>
              </div>
              <p className="mt-1 text-[9px] tracking-[0.06em] text-stone-400">
                H {Math.round(weather.maxTemp)}° / L {Math.round(weather.minTemp)}°
                <span className="ml-2">Feels {Math.round(weather.feelsLike)}°</span>
              </p>
            </>
          ) : null}
        </div>

        <div className="pt-1">
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin text-stone-300" strokeWidth={1.3} />
          ) : weather ? (
            <WeatherIcon code={weather.weatherCode} isDay={weather.isDay} />
          ) : (
            <Cloud className="h-5 w-5 text-stone-300" strokeWidth={1.3} />
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-3 border-t border-stone-100 pt-2.5">
        <button
          type="button"
          onClick={() => setEditingCity((current) => !current)}
          className="text-[8px] uppercase tracking-[0.13em] text-stone-400 transition-colors hover:text-stone-700"
        >
          Change city
        </button>
        <button
          type="button"
          onClick={useCurrentLocation}
          className="flex items-center gap-1 text-[8px] uppercase tracking-[0.13em] text-stone-400 transition-colors hover:text-stone-700"
        >
          <LocateFixed className="h-2.5 w-2.5" strokeWidth={1.5} />
          Use current location
        </button>
      </div>

      {editingCity && (
        <div className="absolute right-0 top-full z-30 mt-2 w-full border border-stone-100 bg-white p-3 shadow-[0_16px_40px_rgba(87,83,78,0.12)]">
          <form onSubmit={searchCity} className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
              placeholder="Search city"
              aria-label="Search for a city"
              className="min-w-0 flex-1 border-b border-stone-200 bg-transparent px-1 py-1.5 text-[10px] text-stone-700 outline-none placeholder:text-stone-300 focus:border-stone-500"
            />
            <button
              type="submit"
              disabled={searching || query.trim().length < 2}
              aria-label="Search"
              className="flex h-7 w-7 items-center justify-center text-stone-400 transition-colors hover:text-stone-700 disabled:text-stone-200"
            >
              {searching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
            </button>
          </form>
          {searchResults.length > 0 && (
            <div className="mt-2 border-t border-stone-100 pt-1">
              {searchResults.map((result) => (
                <button
                  key={`${result.latitude}-${result.longitude}`}
                  type="button"
                  onClick={() => selectLocation({ ...result, source: 'manual' })}
                  className="block w-full px-1 py-2 text-left transition-colors hover:bg-stone-50"
                >
                  <span className="block text-[10px] text-stone-600">{result.name}</span>
                  <span className="mt-0.5 block truncate text-[8px] text-stone-400">
                    {[result.admin1, result.country].filter(Boolean).join(', ')}
                  </span>
                </button>
              ))}
            </div>
          )}
          {locationNote && <p className="mt-2 text-[8px] text-stone-400">{locationNote}</p>}
        </div>
      )}
      {!editingCity && locationNote && (
        <p className="mt-2 text-[8px] text-stone-400">{locationNote}</p>
      )}
    </aside>
  );
}
