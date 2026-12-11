export const SHOE_TYPES = [
  'Sneakers',
  'Sandals',
  'Heels',
  'Ballet Flats',
  'Boots',
  'Loafers',
  'Flip Flops',
  'Mules',
  'Other',
];
export const SHOE_PATTERN_OPTIONS = ['solid', 'animal print', 'sequins / glitter', 'other'];
export const GENERAL_SHOE_HEEL_HEIGHT_OPTIONS = [
  'flat',
  'low heel',
  'mid heel',
  'high heel',
  'platform',
];
const PLATFORM_ONLY = ['flat', 'platform'];
const SHOE_HEELS: Record<string, string[]> = {
  sneakers: PLATFORM_ONLY,
  sandals: PLATFORM_ONLY,
  heels: ['low heel', 'mid heel', 'high heel'],
  'ballet flats': [],
  boots: GENERAL_SHOE_HEEL_HEIGHT_OPTIONS,
  loafers: PLATFORM_ONLY,
  'flip flops': PLATFORM_ONLY,
  mules: PLATFORM_ONLY,
  // Preserve the previous general list for legacy Other shoes.
  other: GENERAL_SHOE_HEEL_HEIGHT_OPTIONS,
};
export function getShoeHeelHeightOptions(type: string): string[] {
  return SHOE_HEELS[type.trim().toLowerCase()] ?? [];
}

/** General legacy normalization keeps the existing recommendation helper's behavior. */
export function normalizeShoeHeelHeight(height?: string): string {
  const normalized = height?.trim().toLowerCase() || '';
  if (normalized === 'low') return 'low heel';
  if (normalized === 'mid') return 'mid heel';
  if (normalized === 'high') return 'high heel';
  return GENERAL_SHOE_HEEL_HEIGHT_OPTIONS.includes(normalized) ? normalized : '';
}
export function getValidShoeHeelHeight(type: string, height?: string): string {
  const normalized = normalizeShoeHeelHeight(height);
  return getShoeHeelHeightOptions(type).includes(normalized) ? normalized : '';
}

export interface ShoeAttributes {
  category: string;
  sub_category?: string;
  shoe_type?: string;
  heel_height?: string;
  pattern?: string;
  legacy_shoe_attributes?: Record<string, string>;
}
function resolveShoeType(value?: string): { type: string; platform?: boolean } | undefined {
  const normalized = value?.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
  if (!normalized) return undefined;
  const canonical = SHOE_TYPES.find((type) => type.toLowerCase() === normalized);
  if (canonical) return { type: canonical };
  const aliases: Record<string, string> = {
    sneaker: 'Sneakers',
    trainer: 'Sneakers',
    trainers: 'Sneakers',
    sandal: 'Sandals',
    heel: 'Heels',
    'high heels': 'Heels',
    pump: 'Heels',
    pumps: 'Heels',
    'ballet flat': 'Ballet Flats',
    boot: 'Boots',
    'ankle boots': 'Boots',
    'knee high boots': 'Boots',
    loafer: 'Loafers',
    'flip flop': 'Flip Flops',
    mule: 'Mules',
  };
  if (aliases[normalized]) return { type: aliases[normalized] };
  if (['platform', 'platforms'].includes(normalized)) return { type: 'Other', platform: true };
  if (normalized.startsWith('platform ')) {
    const base = resolveShoeType(normalized.slice('platform '.length));
    if (base) return { ...base, platform: true };
  }
  return undefined;
}

/** Pure compatibility view. Original fields survive in an additive legacy object. */
export function normalizeShoesItem<T extends ShoeAttributes>(item: T): T {
  if (item.category.trim().toLowerCase() !== 'shoes') return item;
  const next = { ...item };
  // A recognized explicit subcategory (including Other) outranks legacy shoe_type.
  const resolved = resolveShoeType(item.sub_category) ?? resolveShoeType(item.shoe_type);
  next.sub_category =
    resolved?.type ?? (item.sub_category?.trim() || item.shoe_type?.trim() ? 'Other' : undefined);
  next.shoe_type = undefined;
  const height = item.heel_height?.trim()
    ? item.heel_height
    : resolved?.platform
      ? 'platform'
      : undefined;
  if (
    ['Sandals', 'Mules'].includes(next.sub_category ?? '') &&
    ['low heel', 'mid heel', 'high heel'].includes(normalizeShoeHeelHeight(height))
  )
    next.sub_category = 'Heels';
  next.heel_height = getValidShoeHeelHeight(next.sub_category ?? '', height) || undefined;
  const pattern = item.pattern?.trim().toLowerCase();
  next.pattern = SHOE_PATTERN_OPTIONS.find((option) => option === pattern);
  const legacy = { ...item.legacy_shoe_attributes };
  for (const key of ['sub_category', 'shoe_type', 'heel_height', 'pattern'] as const) {
    const original = item[key];
    if (original && next[key] !== original && !(key in legacy)) legacy[key] = original;
  }
  if (Object.keys(legacy).length) next.legacy_shoe_attributes = legacy;
  return next;
}
