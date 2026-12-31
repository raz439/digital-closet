import {
  buildTaxonomyTypeRules,
  getTaxonomyOptions,
  getTaxonomyTypeNames,
} from './clothingTaxonomy';

export const ACCESSORY_TYPES = getTaxonomyTypeNames('accessories');
export const ACCESSORY_PATTERN_OPTIONS = getTaxonomyOptions('accessories', 'Other', 'pattern');
export const ACCESSORY_RULES: Record<string, { patterns: string[] }> = buildTaxonomyTypeRules(
  'accessories',
  { patterns: 'pattern' },
);
export function getAccessoryPatternOptions(type: string): string[] {
  return ACCESSORY_RULES[type.trim().toLowerCase()]?.patterns ?? ACCESSORY_PATTERN_OPTIONS;
}

const TYPE_ALIASES: Record<string, string> = {
  belts: 'Belt',
  scarves: 'Scarf',
  shawl: 'Scarf',
  hats: 'Hat',
  cap: 'Hat',
  'baseball cap': 'Hat',
  beanie: 'Hat',
  'sun glasses': 'Sunglasses',
  shades: 'Sunglasses',
  jewellery: 'Jewelry',
  necklace: 'Jewelry',
  necklaces: 'Jewelry',
  bracelet: 'Jewelry',
  bracelets: 'Jewelry',
  earring: 'Jewelry',
  earrings: 'Jewelry',
  ring: 'Jewelry',
  rings: 'Jewelry',
  watches: 'Watch',
  'wrist watch': 'Watch',
  wristwatch: 'Watch',
  tie: 'Tie / Bow Tie',
  ties: 'Tie / Bow Tie',
  necktie: 'Tie / Bow Tie',
  'bow tie': 'Tie / Bow Tie',
  bowtie: 'Tie / Bow Tie',
  'hair accessory': 'Hair Accessories',
  'hair clip': 'Hair Accessories',
  'hair clips': 'Hair Accessories',
  'hair tie': 'Hair Accessories',
  headband: 'Hair Accessories',
  scrunchie: 'Hair Accessories',
  glove: 'Gloves & Socks',
  gloves: 'Gloves & Socks',
  sock: 'Gloves & Socks',
  socks: 'Gloves & Socks',
  'gloves and socks': 'Gloves & Socks',
};

const PATTERN_ALIASES: Record<string, string> = {
  striped: 'stripes',
  dots: 'polka dots',
  graphic: 'graphic / printed',
  printed: 'graphic / printed',
  geometric: 'graphic / printed',
};

export interface AccessoryAttributes {
  category: string;
  sub_category?: string;
  pattern?: string;
}

/** Normalize approved aliases without mutating the supplied item. */
export function normalizeAccessoriesItem<T extends AccessoryAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'accessories') return item;
  const next = { ...item };
  const type = item.sub_category
    ?.trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*&\s*/g, ' & ');
  next.sub_category =
    ACCESSORY_TYPES.find((value) => value.toLowerCase() === type) ??
    (type ? (TYPE_ALIASES[type] ?? 'Other') : undefined);
  const pattern = item.pattern?.trim().toLowerCase() ?? '';
  next.pattern = getAccessoryPatternOptions(next.sub_category ?? '').find(
    (value) => value === (PATTERN_ALIASES[pattern] ?? pattern),
  );
  return next;
}
