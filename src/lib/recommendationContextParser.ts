import { RecommendationContext } from './outfitRecommendations';
import { STYLE_OPTIONS } from './supabase';

const includesAny = (text: string, terms: string[]) => terms.some((term) => text.includes(term));

const OCCASION_RULES: Array<{ value: string; terms: string[] }> = [
  { value: 'date', terms: ['date', 'דייט'] },
  { value: 'dinner', terms: ['dinner', 'restaurant', 'ארוחת ערב', 'מסעדה'] },
  { value: 'university', terms: ['university', 'campus', 'class', 'אוניברסיטה', 'לימודים'] },
  { value: 'work', terms: ['work', 'office', 'עבודה', 'משרד'] },
  { value: 'going out', terms: ['going out', 'drinks', 'club', 'יציאה', 'בר', 'מועדון'] },
  { value: 'beach', terms: ['beach', 'sea', 'pool', 'vacation', 'ים', 'בריכה', 'חופשה'] },
  { value: 'event', terms: ['event', 'wedding', 'party', 'אירוע', 'חתונה', 'מסיבה'] },
  { value: 'errands', terms: ['errands', 'shopping', 'סידורים', 'קניות'] },
  { value: 'casual', terms: ['casual', "קז'ואל", 'קזואל'] },
];

const STYLE_RULES: Array<{ styles: string[]; terms: string[] }> = [
  { styles: ['girly', 'romantic'], terms: ['cute', 'girly', 'חמוד', 'חמודה', 'נשי', 'רומנטי'] },
  { styles: ['elegant'], terms: ['elegant', 'אלגנטי', 'אלגנטית'] },
  { styles: ['minimal'], terms: ['minimal', 'minimalist', 'מינימלי', 'נקי'] },
  { styles: ['cozy', 'casual'], terms: ['comfortable', 'comfy', 'cozy', 'נוח', 'נוחה', 'נעים'] },
  { styles: ['beachy'], terms: ['beachy', 'קליל', 'קלילה'] },
  { styles: ['sporty'], terms: ['sporty', 'athletic', 'ספורטיבי', 'ספורטיבית'] },
  { styles: ['edgy'], terms: ['edgy', 'נועז', 'נועזת'] },
  { styles: ['classic'], terms: ['classic', 'קלאסי', 'קלאסית'] },
  { styles: ['streetwear'], terms: ['streetwear', 'street style', 'אורבני', 'אורבנית'] },
  { styles: ['business'], terms: ['business', 'עסקי', 'עסקית'] },
  { styles: ['going out'], terms: ['going out look', 'party look', 'לוק יציאה'] },
  { styles: ['casual'], terms: ['casual', 'relaxed', "קז'ואל", 'קזואל', 'יומיומי'] },
  { styles: ['basic'], terms: ['basic', 'בייסיק', 'בסיסי'] },
  { styles: ['bohemian'], terms: ['bohemian', 'boho', 'בוהו'] },
];

const SEASON_RULES = [
  { value: 'spring', terms: ['spring', 'אביב'] },
  { value: 'summer', terms: ['summer', 'קיץ'] },
  { value: 'fall', terms: ['fall', 'autumn', 'סתיו'] },
  { value: 'winter', terms: ['winter', 'חורף'] },
];

export function parseRecommendationContext(input: string): RecommendationContext {
  const text = input.trim().toLocaleLowerCase();
  if (!text) return {};

  const occasion = OCCASION_RULES.find((rule) => includesAny(text, rule.terms))?.value;
  const temperatureMatch = text.match(/(-?\d{1,2}(?:[.,]\d+)?)\s*(?:°\s*c?|degrees?|celsius|מעלות)/i);
  const temperatureC = temperatureMatch ? Number(temperatureMatch[1].replace(',', '.')) : undefined;
  const season = SEASON_RULES.find((rule) => includesAny(text, rule.terms))?.value;
  const desiredStyles = STYLE_RULES
    .filter((rule) => includesAny(text, rule.terms))
    .flatMap((rule) => rule.styles);
  if (occasion === 'beach') desiredStyles.push('beachy', 'casual');

  const weatherIntent = includesAny(text, ['rain', 'rainy', 'גשם', 'גשום', 'גשומה'])
    ? 'rainy'
    : includesAny(text, ['cold', 'קר', 'קרה'])
      ? 'cold'
      : includesAny(text, ['very hot', 'hot', 'חם', 'חמה'])
        ? 'hot'
        : includesAny(text, ['warm', 'חמים', 'חמימה'])
          ? 'warm'
          : undefined;

  const canonicalStyles = [...new Set(desiredStyles)].filter((style) =>
    STYLE_OPTIONS.includes(style as (typeof STYLE_OPTIONS)[number])
  );

  return {
    ...(occasion ? { occasion } : {}),
    ...(temperatureC !== undefined && Number.isFinite(temperatureC) ? { temperatureC } : {}),
    ...(season ? { season } : {}),
    ...(canonicalStyles.length ? { desiredStyles: canonicalStyles } : {}),
    ...(weatherIntent ? { weatherIntent } : {}),
  };
}
