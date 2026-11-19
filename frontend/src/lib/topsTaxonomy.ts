export const TOP_TYPES = [
  'T-Shirt',
  'Tank Top',
  'Halter Top',
  'Strapless',
  'Blouse',
  'Button-Up Shirt',
  'Bodysuit',
  'Other',
];
export const TOP_TYPE_DESCRIPTIONS: Record<string, string> = {
  'T-Shirt': 'A basic top with sleeves, including short-sleeve and long-sleeve tops.',
  'Tank Top': 'A basic sleeveless tank or cami with an open neckline, including spaghetti straps.',
  'Halter Top': 'A top supported around the neck, typically fastening or tying behind it.',
  Strapless: 'A top starting around the chest with no sleeves or shoulder straps.',
  Blouse:
    'A decorative, structured or designed fashion top, including asymmetric, one-shoulder, off-shoulder, draped, ruched and cut-out tops.',
  'Button-Up Shirt':
    'A shirt defined by a front button opening, regardless of fabric, sleeve length or style.',
  Bodysuit:
    'A top that closes underneath the body. This type takes priority over its upper construction.',
  Other: 'Rare edge cases that do not fit another Tops type; use Blouse for general fashion tops.',
};
export const TOP_PATTERN_OPTIONS = [
  'solid',
  'stripes',
  'floral',
  'plaid',
  'animal print',
  'graphic',
  'polka dots',
  'sequins / glitter',
  'other',
];
export const TOP_TEXTURE_MATERIAL_OPTIONS = [
  'ribbed',
  'knit',
  'lace',
  'mesh',
  'satin',
  'velvet',
  'denim',
  'leather / faux leather',
  'other',
];
const SLEEVED = ['short sleeve', 'half sleeve', '3/4 sleeve', 'long sleeve'];
const LENGTHS = ['cropped', 'regular', 'long'];
const BASIC_FITS = ['slim', 'regular', 'loose'];
const GENERAL_FITS = [...BASIC_FITS, 'oversized', 'flowy', 'tailored'];
const SHOULDERS = ['regular', 'thin straps', 'one shoulder', 'off shoulder'];

export interface TopTypeRules {
  sleeves: string[];
  lengths: string[];
  fits: string[];
  shoulders: string[];
}
const TOP_RULES: Record<string, TopTypeRules> = {
  't-shirt': {
    sleeves: SLEEVED,
    lengths: LENGTHS,
    fits: [...BASIC_FITS, 'oversized'],
    shoulders: [],
  },
  'tank top': { sleeves: [], lengths: LENGTHS, fits: BASIC_FITS, shoulders: [] },
  'halter top': { sleeves: [], lengths: LENGTHS, fits: BASIC_FITS, shoulders: [] },
  strapless: { sleeves: [], lengths: LENGTHS, fits: BASIC_FITS, shoulders: [] },
  blouse: {
    sleeves: ['sleeveless', ...SLEEVED],
    lengths: [...LENGTHS, 'asymmetric'],
    fits: GENERAL_FITS,
    shoulders: SHOULDERS,
  },
  'button-up shirt': {
    sleeves: SLEEVED,
    lengths: LENGTHS,
    fits: [...BASIC_FITS, 'oversized', 'tailored'],
    shoulders: [],
  },
  bodysuit: {
    sleeves: ['sleeveless', ...SLEEVED],
    lengths: [],
    fits: ['slim', 'regular', 'flowy'],
    shoulders: ['regular', 'thin straps', 'halter', 'one shoulder', 'off shoulder', 'strapless'],
  },
  other: { sleeves: [], lengths: [], fits: GENERAL_FITS, shoulders: [] },
};
const EMPTY_RULES: TopTypeRules = { sleeves: [], lengths: [], fits: [], shoulders: [] };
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
  if (oldType === 'halter') next.sub_category = 'Halter Top';
  if (sleeve === 'halter' || sleeve === 'strapless') {
    if (oldType === 'bodysuit') next.shoulder_neck_style ||= sleeve;
    else next.sub_category = sleeve === 'halter' ? 'Halter Top' : 'Strapless';
  }
  if (['thin straps', 'one shoulder', 'off shoulder'].includes(sleeve ?? '')) {
    if (oldType !== 'bodysuit' && !(oldType === 'tank top' && sleeve === 'thin straps'))
      next.sub_category = 'Blouse';
    next.shoulder_neck_style ||= sleeve;
  }
  const rules = getTopTypeRules(next.sub_category ?? '');
  next.sleeve_length = valid(rules.sleeves, sleeve === 'long' ? 'long sleeve' : sleeve);
  next.item_length = valid(rules.lengths, item.item_length);
  next.fit = valid(rules.fits, item.fit?.toLowerCase() === 'fitted' ? 'slim' : item.fit);
  next.shoulder_neck_style = valid(rules.shoulders, next.shoulder_neck_style);
  const textures = [...(item.texture_material ?? [])];
  const pattern = item.pattern?.trim().toLowerCase();
  if (pattern === 'knit / ribbed') textures.push('knit', 'ribbed');
  else if (['lace', 'denim'].includes(pattern ?? '')) textures.push(pattern!);
  next.texture_material = [
    ...new Set(
      textures
        .map((value) => valid(TOP_TEXTURE_MATERIAL_OPTIONS, value))
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  const aliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'graphic',
  };
  next.pattern = valid(TOP_PATTERN_OPTIONS, aliases[pattern ?? ''] ?? pattern);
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
