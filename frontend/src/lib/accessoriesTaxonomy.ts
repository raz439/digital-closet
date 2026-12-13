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
