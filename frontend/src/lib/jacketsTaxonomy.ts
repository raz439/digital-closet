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
export const JACKETS_TYPES = ['Blazer', 'Coat', 'Jacket', 'Other'];
const FITS = ['slim', 'regular', 'loose', 'oversized', 'tailored'];
export interface JacketsTypeRules {
  fits: string[];
  lengths: string[];
  sleeves: string[];
  patterns: string[];
}
export const JACKETS_RULES: Record<string, JacketsTypeRules> = {
  blazer: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  coat: {
    fits: FITS,
    lengths: STANDARD_TOP_LENGTHS,
    sleeves: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  jacket: {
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

const EMPTY_RULES: JacketsTypeRules = { fits: [], lengths: [], sleeves: [], patterns: [] };
export function getJacketsTypeRules(type: string): JacketsTypeRules {
  return JACKETS_RULES[type.trim().toLowerCase()] ?? EMPTY_RULES;
}

export interface JacketsAttributes {
  category: string;
  sub_category?: string;
  fit?: string;
  item_length?: string;
  sleeve_length?: string;
  pattern?: string;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());
const TYPE_ALIASES: Record<string, string> = {
  'leather jacket': 'Jacket',
  'denim jacket': 'Jacket',
  'bomber jacket': 'Jacket',
  'rain jacket': 'Jacket',
  'utility jacket': 'Jacket',
  'cropped jacket': 'Jacket',
  'sleeveless jacket': 'Other',
  vest: 'Other',
  'vest jacket': 'Other',
  'vest style jacket': 'Other',
  'trench coat': 'Coat',
  'puffer jacket': 'Coat',
  'puffer coat': 'Coat',
  puffer: 'Coat',
  'padded jacket': 'Coat',
  'padded coat': 'Coat',
  'long coat': 'Coat',
  'cropped puffer': 'Coat',
  'cropped puffer jacket': 'Coat',
  'cropped puffer coat': 'Coat',
};

/** Normalize approved aliases without mutating the supplied item. */
export function normalizeJacketsItem<T extends JacketsAttributes>(item: T): T {
  if (
    !['jackets-coats', 'outerwear', 'jackets & coats', 'jackets and coats'].includes(
      item.category.trim().toLowerCase(),
    )
  )
    return item;
  const next = { ...item, category: 'jackets-coats' };
  const type = item.sub_category
    ?.trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, ' / ');
  next.sub_category =
    JACKETS_TYPES.find((value) => value.toLowerCase() === type) ??
    (type ? (TYPE_ALIASES[type] ?? 'Other') : undefined);
  if (next.sub_category === 'Jacket' && item.sleeve_length?.trim().toLowerCase() === 'sleeveless')
    next.sub_category = 'Other';
  const rules = getJacketsTypeRules(next.sub_category ?? '');
  next.fit = valid(rules.fits, item.fit?.trim().toLowerCase() === 'fitted' ? 'slim' : item.fit);
  next.item_length = valid(rules.lengths, item.item_length);
  const sleeve = item.sleeve_length?.trim().toLowerCase();
  const sleeveAliases: Record<string, string> = {
    short: 'short sleeve',
    half: 'short sleeve',
    'half sleeve': 'short sleeve',
    '3/4': 'long sleeve',
    '3/4 sleeve': 'long sleeve',
    long: 'long sleeve',
  };
  next.sleeve_length = valid(rules.sleeves, sleeveAliases[sleeve ?? ''] ?? sleeve);
  const pattern = item.pattern?.trim().toLowerCase();
  const patternAliases: Record<string, string> = {
    striped: 'stripes',
    graphic: 'graphic / printed',
    printed: 'graphic / printed',
    geometric: 'graphic / printed',
  };
  next.pattern = valid(rules.patterns, patternAliases[pattern ?? ''] ?? pattern);
  return next;
}
