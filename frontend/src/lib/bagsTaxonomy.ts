import {
  buildTaxonomyTypeRules,
  getTaxonomyOptions,
  getTaxonomyTypeNames,
} from './clothingTaxonomy';

export const BAG_TYPES = getTaxonomyTypeNames('bags');
export const BAG_PATTERN_OPTIONS = getTaxonomyOptions('bags', 'Other', 'pattern');
export function getBagPatternOptions(): string[] {
  return BAG_PATTERN_OPTIONS;
}
export const BAG_SIZE_OPTIONS = getTaxonomyOptions('bags', 'Handbag / Shoulder Bag', 'bag_size');
export const BAG_RULES: Record<string, { patterns: string[]; sizes: string[] }> =
  buildTaxonomyTypeRules('bags', { patterns: 'pattern', sizes: 'bag_size' });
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
}

/** Normalize approved aliases without mutating the supplied item. */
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
  return next;
}
