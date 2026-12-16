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
export const TOP_TYPES = [
  'T-Shirt',
  'Tank Top',
  'Button-Up Shirt',
  'Long Sleeve Top',
  'Bodysuit',
  'Strapless',
  'Other',
];
export const TOP_TYPE_DESCRIPTIONS: Record<string, string> = {
  'T-Shirt': 'A top with short or elbow-length sleeves.',
  'Tank Top': 'A top supported by straps, including halter and sleeveless one-shoulder tops.',
  'Button-Up Shirt': 'A sleeved shirt with a full front button closure.',
  'Long Sleeve Top': 'A top with 3/4 or long sleeves outside knitwear and outerwear.',
  Bodysuit: 'Any bodysuit, regardless of sleeve length or neckline.',
  Strapless: 'A top without straps or sleeves.',
  Other: 'A top that does not match the other types.',
};
export const TOP_CLASSIFICATION_RULES = {
  precedenceOverSleeveTypes: ['Bodysuit', 'Button-Up Shirt'],
  shortSleeveLengths: ['short', 'elbow'],
  longSleeveLengths: ['3/4', 'long'],
};
export function getTopPatternOptions(): string[] {
  return STANDARD_PATTERN_OPTIONS;
}
export interface TopTypeRules {
  sleeves: string[];
  lengths: string[];
  fits: string[];
  patterns: string[];
}
const BASIC = ['slim', 'regular', 'loose'];
export const TOP_RULES: Record<string, TopTypeRules> = {
  't-shirt': {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'tank top': {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'flowy'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'button-up shirt': {
    sleeves: ['short sleeve', 'long sleeve'],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'long sleeve top': {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized', 'flowy'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  bodysuit: {
    sleeves: STANDARD_SLEEVES,
    lengths: [],
    fits: ['slim', 'regular', 'flowy'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  strapless: {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'flowy'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  other: {
    sleeves: STANDARD_SLEEVES,
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized', 'flowy'],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
};

const EMPTY_RULES: TopTypeRules = {
  sleeves: [],
  lengths: [],
  fits: [],
  patterns: [],
};
export function getTopTypeRules(type: string): TopTypeRules {
  return TOP_RULES[type.trim().toLowerCase()] ?? EMPTY_RULES;
}

export interface TopAttributes {
  category: string;
  sub_category?: string;
  pattern?: string;
  fit?: string;
  sleeve_length?: string;
  item_length?: string;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());

/** Normalize approved aliases without mutating the supplied item. */
export function normalizeTopsItem<T extends TopAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'tops') return item;
  const next = { ...item };
  const oldType = item.sub_category?.trim().toLowerCase();
  const sleeve = item.sleeve_length?.trim().toLowerCase();
  next.sub_category = valid(
    TOP_TYPES.map((type) => type.toLowerCase()),
    oldType,
  )
    ? TOP_TYPES.find((type) => type.toLowerCase() === oldType)
    : undefined;
  if (oldType === 'halter' || oldType === 'halter top') next.sub_category = 'Tank Top';
  if (oldType === 't-shirt' && ['long', 'long sleeve', '3/4', '3/4 sleeve'].includes(sleeve ?? ''))
    next.sub_category = 'Long Sleeve Top';
  if (!next.sub_category && oldType) next.sub_category = 'Other';
  const rules = getTopTypeRules(next.sub_category ?? '');
  next.sleeve_length = valid(
    rules.sleeves,
    (
      {
        long: 'long sleeve',
        short: 'short sleeve',
        half: 'short sleeve',
        'half sleeve': 'short sleeve',
        '3/4': 'long sleeve',
        '3/4 sleeve': 'long sleeve',
      } as Record<string, string>
    )[sleeve ?? ''] ?? sleeve,
  );
  next.item_length = valid(rules.lengths, item.item_length);
  next.fit = valid(rules.fits, item.fit?.toLowerCase() === 'fitted' ? 'slim' : item.fit);
  const pattern = item.pattern?.trim().toLowerCase();
  const aliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'graphic / printed',
    graphic: 'graphic / printed',
    printed: 'graphic / printed',
  };
  next.pattern = valid(getTopPatternOptions(), aliases[pattern ?? ''] ?? pattern);
  return next;
}
