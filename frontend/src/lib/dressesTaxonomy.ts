export const DRESS_TYPES = ['Dress', 'Jumpsuit', 'Other'];
const SLEEVES = ['sleeveless', 'short sleeve', 'half sleeve', '3/4 sleeve', 'long sleeve'];
const SHOULDERS = ['regular', 'thin straps', 'halter', 'one shoulder', 'off shoulder', 'strapless'];
const PATTERNS = [
  'solid',
  'stripes',
  'floral',
  'plaid',
  'animal print',
  'printed',
  'polka dots',
  'sequins / glitter',
  'other',
];
const TEXTURES = [
  'satin',
  'velvet',
  'lace',
  'mesh',
  'knit',
  'ribbed',
  'denim',
  'leather / faux leather',
  'linen',
  'other',
];
const GENERAL_FITS = ['slim', 'regular', 'loose', 'flowy', 'tailored'];

export interface DressTypeRules {
  fits: string[];
  lengths: string[];
  sleeves: string[];
  shoulders: string[];
  patterns: string[];
  textures: string[];
}
const DRESS_RULES: Record<string, DressTypeRules> = {
  dress: {
    fits: ['slim', 'regular', 'flowy', 'tailored'],
    lengths: ['mini', 'midi', 'maxi'],
    sleeves: SLEEVES,
    shoulders: SHOULDERS,
    patterns: PATTERNS,
    textures: TEXTURES,
  },
  jumpsuit: {
    fits: GENERAL_FITS,
    lengths: ['short', 'knee length', '3/4 length', 'ankle length', 'full length'],
    sleeves: SLEEVES,
    shoulders: SHOULDERS,
    patterns: PATTERNS,
    textures: TEXTURES,
  },
  other: {
    fits: GENERAL_FITS,
    lengths: [],
    sleeves: [],
    shoulders: [],
    patterns: PATTERNS,
    textures: TEXTURES,
  },
};
const EMPTY_RULES: DressTypeRules = {
  fits: [],
  lengths: [],
  sleeves: [],
  shoulders: [],
  patterns: [],
  textures: [],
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
  shoulder_neck_style?: string;
  pattern?: string;
  texture_material?: string[];
  legacy_dress_attributes?: Record<string, string | string[]>;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());

/** Pure read adapter: legacy values are retained without writing or mutating storage. */
export function normalizeDressesItem<T extends DressAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'dresses') return item;
  const next = { ...item };
  next.sub_category =
    DRESS_TYPES.find((type) => type.toLowerCase() === item.sub_category?.trim().toLowerCase()) ??
    item.sub_category;
  const rules = getDressTypeRules(next.sub_category ?? '');
  const sleeve = item.sleeve_length?.trim().toLowerCase();
  const constructionAliases: Record<string, string> = {
    'one-shoulder': 'one shoulder',
    'off-shoulder': 'off shoulder',
  };
  const construction = constructionAliases[sleeve ?? ''] ?? sleeve;
  // An explicit existing shoulder choice takes precedence over a legacy sleeve value.
  const shoulder = valid(rules.shoulders, item.shoulder_neck_style);
  next.shoulder_neck_style =
    shoulder ?? (construction !== 'regular' ? valid(rules.shoulders, construction) : undefined);
  const sleeveAliases: Record<string, string> = {
    long: 'long sleeve',
    short: 'short sleeve',
    half: 'half sleeve',
    '3/4': '3/4 sleeve',
  };
  next.sleeve_length = valid(rules.sleeves, sleeveAliases[sleeve ?? ''] ?? sleeve);
  next.item_length = valid(rules.lengths, item.item_length);
  next.fit = valid(rules.fits, item.fit?.trim().toLowerCase() === 'fitted' ? 'slim' : item.fit);
  const pattern = item.pattern?.trim().toLowerCase();
  const textures = [...(item.texture_material ?? [])];
  if (pattern === 'knit / ribbed') textures.push('knit', 'ribbed');
  else if (['lace', 'denim'].includes(pattern ?? '')) textures.push(pattern!);
  next.texture_material = [
    ...new Set(
      textures
        .map((value) => valid(rules.textures, value))
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const patternAliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    graphic: 'printed',
    geometric: 'printed',
  };
  next.pattern = valid(rules.patterns, patternAliases[pattern ?? ''] ?? pattern);
  const legacy = { ...item.legacy_dress_attributes };
  for (const key of [
    'sub_category',
    'fit',
    'item_length',
    'sleeve_length',
    'shoulder_neck_style',
    'pattern',
    'texture_material',
  ] as const) {
    const original = item[key];
    if (
      original &&
      (!Array.isArray(original) || original.length > 0) &&
      JSON.stringify(next[key]) !== JSON.stringify(original) &&
      !(key in legacy)
    )
      legacy[key] = original;
  }
  if (Object.keys(legacy).length) next.legacy_dress_attributes = legacy;
  return next;
}
