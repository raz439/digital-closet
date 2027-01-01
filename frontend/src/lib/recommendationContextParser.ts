import { RecommendationContext } from './outfitRecommendations';
import { STYLE_OPTIONS } from './wardrobe';

/**
 * Whether the lower-case text has one of the terms as a whole word, so "classic" is not a
 * "class". A Hebrew word may start with letters such as "ל" and "ה" ("לעבודה").
 */
export const matchesAny = (text: string, terms: string[]): boolean =>
  terms.some((term) =>
    new RegExp(`(?:^|[^\\p{L}])[ולבהמשכ]{0,2}${term}s?(?!\\p{L})`, 'u').test(text),
  );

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

  const occasion = OCCASION_RULES.find((rule) => matchesAny(text, rule.terms))?.value;
  const temperatureMatch = text.match(
    /(-?\d{1,2}(?:[.,]\d+)?)\s*(?:°\s*c?|degrees?|celsius|מעלות)/i,
  );
  const temperatureC = temperatureMatch ? Number(temperatureMatch[1].replace(',', '.')) : undefined;
  const season = SEASON_RULES.find((rule) => matchesAny(text, rule.terms))?.value;
  const desiredStyles = STYLE_RULES.filter((rule) => matchesAny(text, rule.terms)).flatMap(
    (rule) => rule.styles,
  );
  if (occasion === 'beach') desiredStyles.push('beachy', 'casual');

  const weatherIntent = matchesAny(text, ['rain', 'rainy', 'גשם', 'גשום', 'גשומה'])
    ? 'rainy'
    : matchesAny(text, ['cold', 'קר', 'קרה'])
      ? 'cold'
      : matchesAny(text, ['very hot', 'hot', 'חם', 'חמה'])
        ? 'hot'
        : matchesAny(text, ['warm', 'חמים', 'חמימה'])
          ? 'warm'
          : undefined;

  const canonicalStyles = [...new Set(desiredStyles)].filter((style) =>
    STYLE_OPTIONS.includes(style as (typeof STYLE_OPTIONS)[number]),
  );

  return {
    ...(occasion ? { occasion } : {}),
    ...(temperatureC !== undefined && Number.isFinite(temperatureC) ? { temperatureC } : {}),
    ...(season ? { season } : {}),
    ...(canonicalStyles.length ? { desiredStyles: canonicalStyles } : {}),
    ...(weatherIntent ? { weatherIntent } : {}),
  };
}

interface OccasionSignalGroup {
  pattern: RegExp;
  signals: string[];
  occasion: string;
  styles: string[];
}

// All matching families contribute signals. The first match supplies only the
// engine's legacy profile hint; rawOccasion remains the user's full request.
const OCCASION_SIGNAL_GROUPS: OccasionSignalGroup[] = [
  {
    pattern:
      /\b(work|office|job|meeting|interview|presentation|conference|internship|business|professional)\b/,
    signals: ['professional'],
    occasion: 'work',
    styles: ['business', 'classic', 'elegant'],
  },
  {
    pattern: /\b(university|college|campus|school|class|lecture|studying|study|library)\b/,
    signals: ['study'],
    occasion: 'university',
    styles: ['casual', 'minimal', 'cozy'],
  },
  {
    pattern: /\b(date|romantic)\b/,
    signals: ['romantic', 'social', 'elevated'],
    occasion: 'date',
    styles: ['romantic', 'elegant', 'going out'],
  },
  {
    pattern: /\b(dinner|restaurant)\b/,
    signals: ['dinner', 'evening', 'social', 'elevated'],
    occasion: 'dinner',
    styles: ['elegant', 'classic'],
  },
  {
    pattern: /\b(wedding|formal|gala|ceremony)\b/,
    signals: ['celebration', 'formal', 'elevated'],
    occasion: 'event',
    styles: ['elegant', 'classic'],
  },
  {
    pattern: /\b(party|birthday|celebration|event|festival|concert)\b/,
    signals: ['celebration', 'social', 'playful'],
    occasion: 'event',
    styles: ['going out', 'edgy'],
  },
  {
    pattern: /\b(girls[?']? night|friends|bar|drinks|cocktails?|pub|club|nightlife|going out)\b/,
    signals: ['going-out', 'evening', 'social', 'playful'],
    occasion: 'going out',
    styles: ['going out', 'elegant'],
  },
  {
    pattern: /\b(beach|sea|pool)\b/,
    signals: ['outdoor', 'beach', 'relaxed'],
    occasion: 'beach',
    styles: ['beachy', 'casual'],
  },
  {
    pattern: /\b(coffee|brunch|errands|shopping|casual|hangout|lunch)\b/,
    signals: ['casual', 'daytime', 'relaxed'],
    occasion: 'casual',
    styles: ['casual', 'basic'],
  },
  {
    pattern: /\b(picnic|park|sightseeing|day trip|city walk|city day|walking|museum)\b/,
    signals: ['day-activity', 'daytime', 'comfortable'],
    occasion: 'casual',
    styles: ['casual', 'minimal'],
  },
  {
    pattern: /\b(vacation|holiday|airport|flight|travel|tourist|sightseeing)\b/,
    signals: ['travel', 'relaxed', 'comfortable'],
    occasion: 'casual',
    styles: ['casual'],
  },
  {
    pattern: /\b(family|hangout)\b/,
    signals: ['social', 'relaxed'],
    occasion: 'casual',
    styles: ['casual'],
  },
];

export function parseOccasionRecommendationContext(input: string): RecommendationContext {
  const rawOccasion = input.trim();
  if (!rawOccasion) return {};
  const parsed = parseRecommendationContext(rawOccasion);
  const groups = OCCASION_SIGNAL_GROUPS.filter((group) =>
    group.pattern.test(rawOccasion.toLowerCase()),
  );
  // Keep explicit style and weather interpretation from the existing parser,
  // without letting its substring occasion matches misclassify custom text.
  const { occasion: _legacyOccasion, ...otherContext } = parsed;
  return {
    ...otherContext,
    rawOccasion,
    occasionSignals: [...new Set(groups.flatMap((group) => group.signals))],
    ...(groups.length ? { occasion: groups[0].occasion } : {}),
    desiredStyles: [
      ...new Set([...(parsed.desiredStyles ?? []), ...groups.flatMap((group) => group.styles)]),
    ],
  };
}

export function occasionDisplayTitle(rawOccasion: string): string {
  return rawOccasion
    .trim()
    .replace(
      /\p{L}[\p{L}\p{M}?']*/gu,
      (word) => word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase(),
    );
}
