export const STANDARD_PATTERN_OPTIONS = [
  'solid',
  'stripes',
  'floral',
  'plaid',
  'animal print',
  'graphic / printed',
  'polka dots',
  'sequins / glitter',
  'other',
];
export const STANDARD_TOP_LENGTHS = ['cropped', 'regular', 'long'];
export const STANDARD_SLEEVES = ['sleeveless', 'short sleeve', 'long sleeve'];
export const KNITWEAR_TYPES = ['Sweater', 'Sweatshirt', 'Hoodie', 'Cardigan', 'Knit Vest', 'Other'];
const FITS = ['slim', 'regular', 'loose', 'oversized'];
export interface KnitwearTypeRules {
  fits: string[];
  lengths: string[];
  sleeves: string[];
  patterns: string[];
}
export const KNITWEAR_RULES: Record<string, KnitwearTypeRules> = {
  sweater: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  sweatshirt: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  hoodie: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  cardigan: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'knit vest': {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  other: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: STANDARD_SLEEVES,
    patterns: STANDARD_PATTERN_OPTIONS,
  },
};

const EMPTY_RULES: KnitwearTypeRules = { fits: [], lengths: [], sleeves: [], patterns: [] };
export function getKnitwearTypeRules(type: string): KnitwearTypeRules {
  return KNITWEAR_RULES[type.trim().toLowerCase()] ?? EMPTY_RULES;
}

export interface KnitwearAttributes {
  category: string;
  sub_category?: string;
  fit?: string;
  item_length?: string;
  sleeve_length?: string;
  pattern?: string;
  legacy_knitwear_attributes?: Record<string, string>;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());
const TYPE_ALIASES: Record<string, string> = {
  pullover: 'Sweater',
  jumper: 'Sweater',
  'knit sweater': 'Sweater',
  'knitted sweater': 'Sweater',
  'knit pullover': 'Sweater',
  'knitted pullover': 'Sweater',
  'pullover / jumper': 'Sweater',
  'knit jumper': 'Sweater',
  'knitted jumper': 'Sweater',
  'pullover sweater': 'Sweater',
  'hooded sweatshirt': 'Hoodie',
  'hooded sweat shirt': 'Hoodie',
  'sweat shirt': 'Sweatshirt',
  'knit cardigan': 'Cardigan',
  'knitted cardigan': 'Cardigan',
  'sweater vest': 'Knit Vest',
  'knitted vest': 'Knit Vest',
};

/** Pure compatibility view; originals are archived, never written to storage on read. */
export function normalizeKnitwearItem<T extends KnitwearAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'knitwear') return item;
  const next = { ...item };
  const type = item.sub_category
    ?.trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, ' / ');
  next.sub_category =
    KNITWEAR_TYPES.find((value) => value.toLowerCase() === type) ??
    (type ? (TYPE_ALIASES[type] ?? 'Other') : undefined);
  const rules = getKnitwearTypeRules(next.sub_category ?? '');
  next.fit = valid(rules.fits, item.fit?.trim().toLowerCase() === 'fitted' ? 'slim' : item.fit);
  next.item_length = valid(rules.lengths, item.item_length);
  const sleeve = item.sleeve_length?.trim().toLowerCase();
  const sleeveAliases: Record<string, string> = {
    short: 'short sleeve',
    half: 'half sleeve',
    '3/4': '3/4 sleeve',
    long: 'long sleeve',
  };
  next.sleeve_length = valid(rules.sleeves, sleeveAliases[sleeve ?? ''] ?? sleeve);
  const pattern = item.pattern?.trim().toLowerCase();
  const patternAliases: Record<string, string> = {
    striped: 'stripes',
    geometric: 'graphic / printed',
    graphic: 'graphic / printed',
    printed: 'graphic / printed',
  };
  next.pattern = valid(rules.patterns, patternAliases[pattern ?? ''] ?? pattern);
  const legacy = { ...item.legacy_knitwear_attributes };
  for (const key of ['sub_category', 'fit', 'item_length', 'sleeve_length', 'pattern'] as const) {
    const original = item[key];
    if (original && next[key] !== original && !(key in legacy)) legacy[key] = original;
  }
  if (Object.keys(legacy).length) next.legacy_knitwear_attributes = legacy;
  return next;
}
