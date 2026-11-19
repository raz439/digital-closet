import { ClothingItem, normalizeCategory } from './supabase';
import type { RecommendationContext, RecommendedOutfit } from './outfitRecommendations';
import type { WeatherData } from './weather';

export interface WeatherOutfitContext {
  weather: WeatherData;
  recommendationContext: RecommendationContext;
  effectiveTemperatureC: number;
  isHot: boolean;
  isCold: boolean;
  isRainy: boolean;
  isWindy: boolean;
}

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

export function getWeatherOutfitContext(weather: WeatherData): WeatherOutfitContext {
  const observedTemperature = (weather.temperature + weather.feelsLike) / 2;
  const dayRangeAdjustment =
    weather.isDay && weather.maxTemp >= 30 && observedTemperature >= 24
      ? Math.min(1.5, (weather.maxTemp - observedTemperature) * 0.15)
      : 0;
  const nightTemperature = !weather.isDay
    ? Math.min(observedTemperature, (observedTemperature + weather.minTemp) / 2)
    : observedTemperature;
  const isWindy = weather.windSpeed >= 25;
  const windAdjustment = isWindy && nightTemperature <= 21 ? 1.5 : 0;
  const effectiveTemperatureC =
    Math.round((nightTemperature + dayRangeAdjustment - windAdjustment) * 10) / 10;
  const isRainy =
    weather.rain > 0 || weather.precipitation > 0 || RAIN_CODES.has(weather.weatherCode);
  const isHot = effectiveTemperatureC >= 27;
  const isCold =
    effectiveTemperatureC <= 16 ||
    (!weather.isDay && weather.minTemp <= 12 && effectiveTemperatureC <= 19);
  const weatherIntent: RecommendationContext['weatherIntent'] = isRainy
    ? 'rainy'
    : isHot
      ? 'hot'
      : isCold
        ? 'cold'
        : effectiveTemperatureC >= 22
          ? 'warm'
          : undefined;

  return {
    weather,
    effectiveTemperatureC,
    isHot,
    isCold,
    isRainy,
    isWindy,
    recommendationContext: {
      temperatureC: effectiveTemperatureC,
      ...(weatherIntent ? { weatherIntent } : {}),
    },
  };
}

const outfitItems = (outfit: RecommendedOutfit): ClothingItem[] =>
  [
    outfit.top,
    outfit.bottom,
    outfit.dress,
    outfit.shoes,
    outfit.bag,
    outfit.jacket,
    outfit.knitwearLayer,
    ...outfit.accessories,
  ].filter((item): item is ClothingItem => Boolean(item));

export function getWeatherSuggestionNote(
  outfit: RecommendedOutfit,
  anchorItem: ClothingItem,
  context?: WeatherOutfitContext,
): string | undefined {
  if (!context) return undefined;
  const hasLayer = Boolean(outfit.jacket || outfit.knitwearLayer);
  const shoeType = (outfit.shoes.shoe_type || outfit.shoes.sub_category || '').trim().toLowerCase();
  const hasOpenShoes = ['sandals', 'flip flops'].includes(shoeType);

  if (
    context.isRainy &&
    !hasOpenShoes &&
    (hasLayer || ['boots', 'sneakers', 'loafers'].includes(shoeType))
  ) {
    return 'A rain-friendly look with practical footwear.';
  }
  if (context.isCold && hasLayer) {
    const anchorCategory = normalizeCategory(anchorItem.category);
    return ['tops', 'dresses'].includes(anchorCategory)
      ? `Built around ${anchorItem.name} with an extra layer for cooler weather.`
      : 'Extra layering for cooler weather.';
  }
  if (context.isWindy && context.effectiveTemperatureC <= 21 && hasLayer) {
    return 'A light outer layer for cool, windy conditions.';
  }
  if (context.isHot && !hasLayer) {
    const mainItems = outfitItems(outfit).filter((item) =>
      ['tops', 'bottoms', 'dresses'].includes(normalizeCategory(item.category)),
    );
    const hasLightMain = mainItems.some((item) =>
      ['tank top', 'strapless', 't-shirt', 'shorts', 'skirt', 'dress'].includes(
        item.sub_category?.trim().toLowerCase() || '',
      ),
    );
    if (hasLightMain) return 'A lighter combination for warm conditions.';
  }
  return undefined;
}
