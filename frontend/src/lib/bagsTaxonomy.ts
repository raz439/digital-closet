export const BAG_TYPES = ['Handbag / Shoulder Bag', 'Clutch', 'Backpack', 'Other'];
export const BAG_PATTERN_OPTIONS = ['solid', 'animal print', 'sequins / glitter', 'other'];
export function getBagPatternOptions(): string[] {
  return BAG_PATTERN_OPTIONS;
}
export const BAG_SIZE_OPTIONS = ['small', 'medium', 'large'];
export const BAG_RULES: Record<string, { patterns: string[]; sizes: string[] }> = {
  'handbag / shoulder bag': { patterns: BAG_PATTERN_OPTIONS, sizes: BAG_SIZE_OPTIONS },
  clutch: { patterns: BAG_PATTERN_OPTIONS, sizes: [] },
  backpack: { patterns: BAG_PATTERN_OPTIONS, sizes: [] },
  other: { patterns: BAG_PATTERN_OPTIONS, sizes: [] },
};
export function getBagTypeSizeOptions(type: string): string[] {
  return type === 'Handbag / Shoulder Bag' ? BAG_RULES['handbag / shoulder bag'].sizes : [];
}
const REGULAR_BAG_ALIASES = new Set([
  'handbag',
  'handbags',
  'hand bag',
  'shoulder bag',
  'shoulder bags',
  'crossbody',
  'crossbody bag',
  'crossbody bags',
  'cross body',
  'cross body bag',
  'tote',
  'tote bag',
  'tote bags',
  'everyday bag',
  'hobo',
  'hobo bag',
  'satchel',
  'satchel bag',
  'bucket',
  'bucket bag',
]);

export interface BagAttributes {
  category: string;
  sub_category?: string;
  pattern?: string;
  legacy_bag_attributes?: Record<string, string>;
}

/** Read-only compatibility view. No item mutation or storage writes. */
export function normalizeBagsItem<T extends BagAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'bags') return item;
  const next = { ...item };
  const type = item.sub_category
    ?.trim()
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, ' / ');
  next.sub_category = BAG_TYPES.find((value) => value.toLowerCase() === type);
  if (!next.sub_category && type) {
    if (REGULAR_BAG_ALIASES.has(type)) next.sub_category = 'Handbag / Shoulder Bag';
    else if (['clutch bag', 'clutches'].includes(type)) next.sub_category = 'Clutch';
    else if (['back pack', 'backpacks', 'backpack bag'].includes(type))
      next.sub_category = 'Backpack';
    else next.sub_category = 'Other';
  }
  next.pattern = getBagPatternOptions().find(
    (value) => value === item.pattern?.trim().toLowerCase(),
  );
  const legacy = { ...item.legacy_bag_attributes };
  for (const key of ['sub_category', 'pattern'] as const) {
    const original = item[key];
    if (original && next[key] !== original && !(key in legacy)) legacy[key] = original;
  }
  if (Object.keys(legacy).length) next.legacy_bag_attributes = legacy;
  return next;
}
