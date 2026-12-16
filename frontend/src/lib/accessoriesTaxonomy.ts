export const ACCESSORY_TYPES = [
  'Belt',
  'Scarf',
  'Hat',
  'Sunglasses',
  'Jewelry',
  'Watch',
  'Hair Accessories',
  'Gloves & Socks',
  'Other',
];
export const ACCESSORY_PATTERN_OPTIONS = ['solid', 'animal print', 'sequins / glitter', 'other'];
export const ACCESSORY_RULES: Record<string, { patterns: string[] }> = {
  belt: { patterns: ACCESSORY_PATTERN_OPTIONS },
  scarf: { patterns: ACCESSORY_PATTERN_OPTIONS },
  hat: { patterns: ACCESSORY_PATTERN_OPTIONS },
  sunglasses: { patterns: ACCESSORY_PATTERN_OPTIONS },
  jewelry: { patterns: [] },
  watch: { patterns: [] },
  'hair accessories': { patterns: ACCESSORY_PATTERN_OPTIONS },
  'gloves & socks': { patterns: ACCESSORY_PATTERN_OPTIONS },
  other: { patterns: ACCESSORY_PATTERN_OPTIONS },
};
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
  next.pattern = getAccessoryPatternOptions(next.sub_category ?? '').find(
    (value) => value === item.pattern?.trim().toLowerCase(),
  );
  return next;
}
