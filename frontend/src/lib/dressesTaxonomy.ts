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
export const STANDARD_PANTS_LENGTHS = [
  'short',
  'knee length',
  '3/4 length',
  'ankle length',
  'full length',
];
export const STANDARD_SLEEVES = ['sleeveless', 'short sleeve', 'long sleeve'];
export const DRESS_TYPES = ['Dress', 'Jumpsuit', 'Other'];
export interface DressTypeRules {
  fits: string[];
  lengths: string[];
  sleeves: string[];
  patterns: string[];
}
const common = {
  sleeves: STANDARD_SLEEVES,
  patterns: STANDARD_PATTERN_OPTIONS,
};
export const DRESS_RULES: Record<string, DressTypeRules> = {
  dress: {
    ...common,
    fits: ['slim', 'regular', 'loose', 'flowy'],
    lengths: ['mini', 'midi', 'maxi'],
  },
  jumpsuit: {
    ...common,
    fits: ['slim', 'regular', 'loose', 'flowy', 'tailored'],
    lengths: STANDARD_PANTS_LENGTHS,
  },
  other: {
    ...common,
    fits: ['slim', 'regular', 'loose', 'flowy', 'tailored'],
    lengths: ['mini', 'midi', 'maxi', ...STANDARD_PANTS_LENGTHS],
  },
};

const EMPTY_RULES: DressTypeRules = {
  fits: [],
  lengths: [],
  sleeves: [],
  patterns: [],
};
export function getDressTypeRules(type: string): DressTypeRules {
  return DRESS_RULES[type.trim().toLowerCase()] ?? EMPTY_RULES;
}

export interface DressAttributes {
  category: string;
  sub_category?: string;
  fit?: string;
  item_length?: string;
  sleeve_length?: string;
  pattern?: string;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());

/** Normalize approved aliases without mutating the supplied item. */
export function normalizeDressesItem<T extends DressAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'dresses') return item;
  const next = { ...item };
  next.sub_category = DRESS_TYPES.find(
    (type) => type.toLowerCase() === item.sub_category?.trim().toLowerCase(),
  );
  if (!next.sub_category && item.sub_category?.trim()) next.sub_category = 'Other';
  const rules = getDressTypeRules(next.sub_category ?? '');
  const sleeve = item.sleeve_length?.trim().toLowerCase();
  const sleeveAliases: Record<string, string> = {
    long: 'long sleeve',
    short: 'short sleeve',
    half: 'short sleeve',
    'half sleeve': 'short sleeve',
    '3/4': 'long sleeve',
    '3/4 sleeve': 'long sleeve',
  };
  next.sleeve_length = valid(rules.sleeves, sleeveAliases[sleeve ?? ''] ?? sleeve);
  next.item_length = valid(rules.lengths, item.item_length);
  next.fit = valid(rules.fits, item.fit?.trim().toLowerCase() === 'fitted' ? 'slim' : item.fit);
  const pattern = item.pattern?.trim().toLowerCase();
  const patternAliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    graphic: 'graphic / printed',
    printed: 'graphic / printed',
    geometric: 'graphic / printed',
  };
  next.pattern = valid(rules.patterns, patternAliases[pattern ?? ''] ?? pattern);
  return next;
}
