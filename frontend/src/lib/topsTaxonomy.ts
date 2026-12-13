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
// Kept only for compatibility with historical records; not an active attribute.
export const TOP_TEXTURE_MATERIAL_OPTIONS: string[] = [];
export interface TopTypeRules {
  sleeves: string[];
  lengths: string[];
  fits: string[];
  shoulders: string[];
  patterns: string[];
}
const BASIC = ['slim', 'regular', 'loose'];
export const TOP_RULES: Record<string, TopTypeRules> = {
  't-shirt': {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'tank top': {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'flowy'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'button-up shirt': {
    sleeves: ['short sleeve', 'long sleeve'],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  'long sleeve top': {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized', 'flowy'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  bodysuit: {
    sleeves: STANDARD_SLEEVES,
    lengths: [],
    fits: ['slim', 'regular', 'flowy'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  strapless: {
    sleeves: [],
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'flowy'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
  other: {
    sleeves: STANDARD_SLEEVES,
    lengths: STANDARD_TOP_LENGTHS,
    fits: [...BASIC, 'oversized', 'flowy'],
    shoulders: [],
    patterns: STANDARD_PATTERN_OPTIONS,
  },
};

const EMPTY_RULES: TopTypeRules = {
  sleeves: [],
  lengths: [],
  fits: [],
  shoulders: [],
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
  shoulder_neck_style?: string;
  texture_material?: string[];
  // Original nonempty values displaced by the compatibility normalization.
  // This is additive and is never overwritten by later normalization passes.
  legacy_top_attributes?: Record<string, string>;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());

/** Pure read adapter. It does not write storage or mutate the supplied item. */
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
    : item.sub_category;
  if (oldType === 'halter' || oldType === 'halter top') next.sub_category = 'Tank Top';
  if (oldType === 't-shirt' && ['long', 'long sleeve', '3/4', '3/4 sleeve'].includes(sleeve ?? ''))
    next.sub_category = 'Long Sleeve Top';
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
  const textures = [...(item.texture_material ?? [])];
  const pattern = item.pattern?.trim().toLowerCase();
  if (pattern === 'knit / ribbed') textures.push('knit', 'ribbed');
  else if (['lace', 'denim'].includes(pattern ?? '')) textures.push(pattern!);
  const aliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'graphic / printed',
    graphic: 'graphic / printed',
    printed: 'graphic / printed',
  };
  next.pattern = valid(getTopPatternOptions(), aliases[pattern ?? ''] ?? pattern);
  const legacy = { ...item.legacy_top_attributes };
  for (const key of [
    'sub_category',
    'pattern',
    'fit',
    'sleeve_length',
    'item_length',
    'shoulder_neck_style',
  ] as const) {
    const original = item[key];
    if (original && next[key] !== original && !(key in legacy)) legacy[key] = original;
  }
  if (Object.keys(legacy).length) next.legacy_top_attributes = legacy;
  return next;
}
