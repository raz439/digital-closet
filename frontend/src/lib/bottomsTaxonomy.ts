export const STANDARD_PANTS_LENGTHS = [
  'short',
  'knee length',
  '3/4 length',
  'ankle length',
  'full length',
];
export const STANDARD_RISES = ['low rise', 'mid rise', 'high rise'];
export const BOTTOM_TYPES = ['Jeans', 'Pants', 'Sweatpants', 'Leggings', 'Skirt', 'Other'];
export interface BottomTypeRules {
  fits: string[];
  lengths: string[];
  rises: string[];
  patterns: string[];
  textures: string[];
}
const jeans = [
  'skinny',
  'straight',
  'wide leg',
  'flared / bootcut',
  'baggy',
  'balloon / barrel',
  'mom',
];
const pants = ['slim', 'regular', 'loose', 'flowy', 'tailored'];
const skirtLengths = ['mini', 'midi', 'maxi'];
export const BOTTOM_RULES: Record<string, BottomTypeRules> = {
  jeans: {
    fits: jeans,
    lengths: STANDARD_PANTS_LENGTHS,
    rises: STANDARD_RISES,
    patterns: ['solid', 'stripes', 'ripped', 'printed', 'other'],
    textures: [],
  },
  pants: {
    fits: pants,
    lengths: STANDARD_PANTS_LENGTHS,
    rises: STANDARD_RISES,
    patterns: [
      'solid',
      'stripes',
      'plaid',
      'floral',
      'animal print',
      'printed',
      'polka dots',
      'other',
    ],
    textures: [],
  },
  sweatpants: {
    fits: ['slim', 'regular', 'baggy'],
    lengths: STANDARD_PANTS_LENGTHS,
    rises: [],
    patterns: ['solid', 'stripes', 'graphic / printed', 'other'],
    textures: [],
  },
  leggings: {
    fits: ['slim', 'flared'],
    lengths: STANDARD_PANTS_LENGTHS,
    rises: STANDARD_RISES,
    patterns: ['solid', 'printed', 'stripes', 'animal print', 'other'],
    textures: [],
  },
  skirt: {
    fits: ['slim', 'regular', 'flowy'],
    lengths: skirtLengths,
    rises: STANDARD_RISES,
    patterns: [
      'solid',
      'stripes',
      'floral',
      'plaid',
      'animal print',
      'printed',
      'polka dots',
      'sequins / glitter',
      'other',
    ],
    textures: [],
  },
  other: {
    fits: [...new Set([...jeans, ...pants, 'flared'])],
    lengths: [...STANDARD_PANTS_LENGTHS, ...skirtLengths],
    rises: STANDARD_RISES,
    patterns: [
      'solid',
      'stripes',
      'ripped',
      'printed',
      'plaid',
      'floral',
      'animal print',
      'polka dots',
      'graphic / printed',
      'sequins / glitter',
      'other',
    ],
    textures: [],
  },
};

const EMPTY_RULES: BottomTypeRules = {
  fits: [],
  lengths: [],
  rises: [],
  patterns: [],
  textures: [],
};
export function getBottomTypeRules(type: string): BottomTypeRules {
  return BOTTOM_RULES[type.trim().toLowerCase()] ?? EMPTY_RULES;
}

export interface BottomAttributes {
  category: string;
  sub_category?: string;
  fit?: string;
  item_length?: string;
  rise?: string;
  pattern?: string;
  texture_material?: string[];
  legacy_bottom_attributes?: Record<string, string | string[]>;
}
const valid = (options: string[], value?: string) =>
  options.find((option) => option === value?.trim().toLowerCase());

/** Pure compatibility view; original values are archived and storage is not written. */
export function normalizeBottomsItem<T extends BottomAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'bottoms') return item;
  const next = { ...item };
  const oldType = item.sub_category?.trim().toLowerCase();
  next.sub_category =
    BOTTOM_TYPES.find((type) => type.toLowerCase() === oldType) ?? item.sub_category;
  const textures = [...(item.texture_material ?? [])];
  if (['shorts', 'denim shorts', 'jean shorts'].includes(oldType ?? '')) {
    const isDenim =
      oldType !== 'shorts' ||
      item.pattern?.trim().toLowerCase() === 'denim' ||
      textures.some((value) => value.trim().toLowerCase() === 'denim');
    next.sub_category = isDenim ? 'Jeans' : 'Pants';
    next.item_length = 'short';
  }
  if (oldType === 'tailored pants') {
    next.sub_category = 'Pants';
    next.fit = 'tailored';
  }
  const type = next.sub_category?.toLowerCase() ?? '';
  const rules = getBottomTypeRules(type);
  const fit = next.fit?.trim().toLowerCase();
  const fitAliases: Record<string, string> =
    type === 'jeans'
      ? {
          'wide-leg': 'wide leg',
          flared: 'flared / bootcut',
          bootcut: 'flared / bootcut',
          balloon: 'balloon / barrel',
          barrel: 'balloon / barrel',
        }
      : type === 'skirt'
        ? { fitted: 'slim' }
        : { fitted: 'slim' };
  next.fit = valid(rules.fits, fitAliases[fit ?? ''] ?? fit);
  next.item_length = valid(rules.lengths, next.item_length);
  next.rise = valid(rules.rises, next.rise);
  const pattern = item.pattern?.trim().toLowerCase();
  if (pattern === 'knit / ribbed') textures.push('knit', 'ribbed');
  else if (['denim', 'lace'].includes(pattern ?? '')) textures.push(pattern!);
  const patternAliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'printed',
  };
  patternAliases.graphic = type === 'sweatpants' ? 'graphic / printed' : 'printed';
  if (type === 'sweatpants') patternAliases.printed = 'graphic / printed';
  next.pattern = valid(rules.patterns, patternAliases[pattern ?? ''] ?? pattern);
  const legacy = { ...item.legacy_bottom_attributes };
  for (const key of [
    'sub_category',
    'fit',
    'item_length',
    'rise',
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
  if (Object.keys(legacy).length) next.legacy_bottom_attributes = legacy;
  return next;
}
