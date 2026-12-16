import {
  JACKETS_TYPES,
  getJacketsTypeRules as getJacketsTypeRulesWithOptions,
  normalizeJacketsItem as normalizeJacketsItemWithOptions,
} from './jacketsTaxonomy';
import {
  KNITWEAR_TYPES,
  getKnitwearTypeRules as getKnitwearTypeRulesWithOptions,
  normalizeKnitwearItem as normalizeKnitwearItemWithOptions,
} from './knitwearTaxonomy';
import {
  BAG_TYPES,
  getBagPatternOptions,
  getBagTypeSizeOptions,
  normalizeBagsItem as normalizeBagsItemWithOptions,
} from './bagsTaxonomy';
import {
  ACCESSORY_TYPES,
  getAccessoryPatternOptions,
  normalizeAccessoriesItem,
} from './accessoriesTaxonomy';
export { normalizeAccessoriesItem } from './accessoriesTaxonomy';
export { BAG_SIZE_OPTIONS } from './bagsTaxonomy';
export { BOOT_LENGTH_OPTIONS } from './shoesTaxonomy';
import {
  SHOE_TYPES,
  getShoePatternOptions,
  getShoeBootLengthOptions,
  GENERAL_SHOE_HEEL_HEIGHT_OPTIONS,
  getShoeHeelHeightOptions,
  getValidShoeHeelHeight,
  normalizeShoeHeelHeight,
  normalizeShoesItem as normalizeShoesItemWithOptions,
} from './shoesTaxonomy';
import {
  DRESS_TYPES,
  getDressTypeRules as getDressTypeRulesWithOptions,
  normalizeDressesItem as normalizeDressesItemWithOptions,
} from './dressesTaxonomy';
import {
  BOTTOM_TYPES,
  getBottomTypeRules as getBottomTypeRulesWithOptions,
  normalizeBottomsItem as normalizeBottomsItemWithOptions,
} from './bottomsTaxonomy';
import {
  TOP_TYPES,
  getTopPatternOptions,
  getTopTypeRules as getTopTypeRulesWithOptions,
  normalizeTopsItem as normalizeTopsItemWithOptions,
} from './topsTaxonomy';

const getTopTypeRules = getTopTypeRulesWithOptions;
const getBottomTypeRules = getBottomTypeRulesWithOptions;
const getDressTypeRules = getDressTypeRulesWithOptions;
const getKnitwearTypeRules = getKnitwearTypeRulesWithOptions;
const getJacketsTypeRules = getJacketsTypeRulesWithOptions;
export const normalizeTopsItem = normalizeTopsItemWithOptions;
export const normalizeBottomsItem = normalizeBottomsItemWithOptions;
export const normalizeDressesItem = normalizeDressesItemWithOptions;
export const normalizeKnitwearItem = normalizeKnitwearItemWithOptions;
export const normalizeJacketsItem = normalizeJacketsItemWithOptions;
export const normalizeBagsItem = normalizeBagsItemWithOptions;
export const normalizeShoesItem = normalizeShoesItemWithOptions;

// Types for wardrobe application
// Browser persistence uses localStorage.

export type Category =
  | 'tops'
  | 'bottoms'
  | 'dresses'
  | 'knitwear'
  | 'jackets-coats'
  | 'shoes'
  | 'bags'
  | 'accessories'
  | 'outerwear';
export type Style =
  | 'casual'
  | 'basic'
  | 'elegant'
  | 'classic'
  | 'sporty'
  | 'streetwear'
  | 'going out'
  | 'girly'
  | 'romantic'
  | 'minimal'
  | 'business'
  | 'bohemian'
  | 'edgy'
  | 'cozy'
  | 'beachy';
export type Season = 'spring' | 'summer' | 'fall' | 'winter' | 'all year';
export type Occasion = 'casual' | 'work' | 'party' | 'date' | 'travel';

export const CATEGORY_OPTIONS: Category[] = [
  'tops',
  'bottoms',
  'dresses',
  'knitwear',
  'jackets-coats',
  'shoes',
  'bags',
  'accessories',
];
export const STYLE_OPTIONS: Style[] = [
  'casual',
  'basic',
  'elegant',
  'classic',
  'sporty',
  'streetwear',
  'going out',
  'girly',
  'romantic',
  'minimal',
  'business',
  'bohemian',
  'edgy',
  'cozy',
  'beachy',
];
export const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year'];

export const COLOR_OPTIONS = [
  { value: 'white', label: 'White', hex: '#F5F5F0' },
  { value: 'beige', label: 'Beige', hex: '#D4C5B0' },
  { value: 'brown', label: 'Brown', hex: '#4a3218' },
  { value: 'black', label: 'Black', hex: '#1C1C1C' },
  { value: 'gray', label: 'Gray', hex: '#9B9B9B' },
  { value: 'blue', label: 'Blue', hex: '#216eb2' },
  { value: 'green', label: 'Green', hex: '#0a9a22' },
  { value: 'yellow', label: 'Yellow', hex: '#e0d539' },
  { value: 'orange', label: 'Orange', hex: '#e28233' },
  { value: 'red', label: 'Red', hex: '#aa1609' },
  { value: 'pink', label: 'Pink', hex: '#f385b3' },
  { value: 'purple', label: 'Purple', hex: '#6e1591' },
  { value: 'burgundy', label: 'Burgundy', hex: '#3f0111' },
  { value: 'gold', label: 'Gold', hex: '#C9A84C' },
  { value: 'silver', label: 'Silver', hex: '#C0C0C0' },
] as const;

export const COLOR_VALUES: string[] = COLOR_OPTIONS.map((color) => color.value);

const TYPE_OPTIONS_BY_CATEGORY: Record<string, string[]> = {
  tops: TOP_TYPES,
  bottoms: BOTTOM_TYPES,
  dresses: DRESS_TYPES,
  knitwear: KNITWEAR_TYPES,
  'jackets-coats': JACKETS_TYPES,
  shoes: SHOE_TYPES,
  bags: BAG_TYPES,
  accessories: ACCESSORY_TYPES,
};

export function getTypeOptions(category: Category | ''): string[] {
  const categoryKey = category.trim().toLowerCase();
  return categoryKey ? (TYPE_OPTIONS_BY_CATEGORY[categoryKey] ?? []) : [];
}

export function getValidSubCategory(category: Category | '', subCategory: string): string {
  const normalizedType = subCategory.trim().toLowerCase();
  if (!subCategory) return '';
  return getTypeOptions(category).find((option) => option.toLowerCase() === normalizedType) ?? '';
}

export const FIT_OPTIONS = ['slim', 'regular', 'loose', 'oversized', 'flowy', 'tailored'];
export const HEEL_HEIGHT_OPTIONS = GENERAL_SHOE_HEEL_HEIGHT_OPTIONS;

function normalizeOption(value: string): string {
  // "knee-high", "knee_high" and "Knee High" all match the option "knee high".
  return value
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, ' ');
}

export function getPatternOptions(category: Category | '', subCategory: string): string[] {
  if (category === 'tops') return getTopPatternOptions();
  if (category === 'bottoms') return getBottomTypeRules(subCategory).patterns;
  if (category === 'dresses') return getDressTypeRules(subCategory).patterns;
  if (category === 'knitwear') return getKnitwearTypeRules(subCategory).patterns;
  if (category === 'jackets-coats') return getJacketsTypeRules(subCategory).patterns;
  if (category === 'shoes') return getShoePatternOptions();
  if (category === 'bags') return getBagPatternOptions();
  if (category === 'accessories') return getAccessoryPatternOptions(subCategory);
  return [];
}

export function getItemLengthOptions(category: Category | '', subCategory: string): string[] {
  if (category === 'tops') return getTopTypeRules(subCategory).lengths;
  if (category === 'dresses') return getDressTypeRules(subCategory).lengths;
  if (category === 'knitwear') return getKnitwearTypeRules(subCategory).lengths;
  if (category === 'jackets-coats') return getJacketsTypeRules(subCategory).lengths;
  if (category === 'bottoms') return getBottomTypeRules(subCategory).lengths;
  return [];
}

function getValidOption(options: string[], value: string): string {
  const normalized = normalizeOption(value);
  return options.find((option) => normalizeOption(option) === normalized) ?? '';
}

export function getValidPattern(
  category: Category | '',
  subCategory: string,
  pattern: string,
): string {
  const aliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'graphic',
  };
  if (['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(category)) {
    aliases.graphic = 'graphic / printed';
    aliases.printed = 'graphic / printed';
    aliases.geometric = 'graphic / printed';
  }
  const normalized = normalizeOption(pattern);
  return getValidOption(getPatternOptions(category, subCategory), aliases[normalized] ?? pattern);
}

export function getValidItemLength(
  category: Category | '',
  subCategory: string,
  length: string,
): string {
  return getValidOption(getItemLengthOptions(category, subCategory), length);
}

export function categoryHasFit(category: Category | ''): boolean {
  return ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(category);
}

export function categoryHasSleeves(category: Category | ''): boolean {
  return ['tops', 'dresses', 'knitwear', 'jackets-coats'].includes(category);
}

export function itemTypeHasSleeveLength(category: Category | '', subCategory: string): boolean {
  if (category === 'jackets-coats') return getJacketsTypeRules(subCategory).sleeves.length > 0;
  if (category === 'knitwear') return getKnitwearTypeRules(subCategory).sleeves.length > 0;
  if (category === 'tops') return getTopTypeRules(subCategory).sleeves.length > 0;
  if (category === 'dresses') return getDressTypeRules(subCategory).sleeves.length > 0;
  return categoryHasSleeves(category) && normalizeOption(subCategory) !== 'strapless';
}

export function getSleeveOptions(category: Category | '', subCategory = ''): string[] {
  if (category === 'jackets-coats') return getJacketsTypeRules(subCategory).sleeves;
  if (category === 'tops') return getTopTypeRules(subCategory).sleeves;
  if (category === 'dresses') return getDressTypeRules(subCategory).sleeves;
  if (category === 'knitwear') return getKnitwearTypeRules(subCategory).sleeves;
  return [];
}

export function getValidSleeveLength(
  category: Category | '',
  sleeveLength: string,
  subCategory = '',
): string {
  const aliases: Record<string, string> = {
    half: 'short sleeve',
    'half sleeve': 'short sleeve',
    '3/4': 'long sleeve',
    '3/4 sleeve': 'long sleeve',
  };
  return getValidOption(
    getSleeveOptions(category, subCategory),
    aliases[normalizeOption(sleeveLength)] ?? sleeveLength,
  );
}

export function getFitOptions(category: Category | '', subCategory: string): string[] {
  if (category === 'jackets-coats') return getJacketsTypeRules(subCategory).fits;
  if (category === 'knitwear') return getKnitwearTypeRules(subCategory).fits;
  if (category === 'tops') return getTopTypeRules(subCategory).fits;
  if (category === 'bottoms') return getBottomTypeRules(subCategory).fits;
  if (category === 'dresses') return getDressTypeRules(subCategory).fits;
  return categoryHasFit(category) ? FIT_OPTIONS : [];
}
export function getValidFit(category: Category | '', subCategory: string, fit: string): string {
  return getValidOption(
    getFitOptions(category, subCategory),
    normalizeFit(fit, category, subCategory) ?? '',
  );
}

export function getRiseOptions(category: Category | '', subCategory: string): string[] {
  return category === 'bottoms' ? getBottomTypeRules(subCategory).rises : [];
}
export function getValidRise(category: Category | '', subCategory: string, rise: string): string {
  return getValidOption(getRiseOptions(category, subCategory), rise);
}

export function getHeelHeightOptions(category: Category | '', subCategory: string): string[] {
  return category === 'shoes' ? getShoeHeelHeightOptions(subCategory) : [];
}
export function getValidHeelHeight(
  category: Category | '',
  subCategory: string,
  height: string,
): string {
  return category === 'shoes' ? getValidShoeHeelHeight(subCategory, height) : '';
}

export function getBootLengthOptions(category: Category | '', subCategory: string): string[] {
  return category === 'shoes' ? getShoeBootLengthOptions(subCategory) : [];
}
export function getBagSizeOptions(category: Category | '', subCategory: string): string[] {
  return category === 'bags' ? getBagTypeSizeOptions(subCategory) : [];
}
export function getValidBootLength(
  category: Category | '',
  subCategory: string,
  value: string,
): string {
  return getValidOption(getBootLengthOptions(category, subCategory), value);
}
export function getValidBagSize(
  category: Category | '',
  subCategory: string,
  value: string,
): string {
  return getValidOption(getBagSizeOptions(category, subCategory), value);
}

export interface ClothingItem {
  id: string;
  user_id: string | null;
  name: string;
  category: Category;
  color: string;
  style: Style | Style[];
  season: Season | Season[];
  image_url: string;
  original_image_url?: string;
  high_quality_cutout_url?: string;
  background_removal_mode?: 'standard' | 'preserve_texture';
  brand: string;
  notes: string;
  favorite: boolean;
  created_at: string;
  sub_category?: string;
  colors?: string[];
  pattern?: string;
  fit?: string;
  sleeve_length?: string;
  item_length?: string;
  shoe_type?: string;
  heel_height?: string;
  boot_length?: string;
  bag_size?: string;
  rise?: string;
  product_url?: string;
  has_image?: boolean;
}

export interface Outfit {
  id: string;
  user_id: string | null;
  name: string;
  occasion: Occasion;
  season: Season | Season[];
  created_at: string;
  outfit_items?: OutfitItem[];
}

export interface OutfitItem {
  id: string;
  outfit_id: string;
  clothing_item_id: string;
  position: number;
  x?: number;
  y?: number;
  scale?: number;
  zIndex?: number;
  rotation?: number;
  snapshot_image_ref?: string;
  snapshot_category?: Category;
  clothing_items?: ClothingItem;
}

// AI Tag types
export interface AITags {
  category: string;
  subCategory: string;
  colors: string[];
  pattern: string;
  fit: string;
  sleeveLength: string;
  itemLength: string;
  style: string;
  season: string;
  rise?: string;
  heelHeight?: string;
  bootLength?: string;
  bagSize?: string;
}

export function normalizeAITags(tags: AITags): AITags {
  const normalizedCategory = normalizeCategory(tags.category || '');
  const category = CATEGORY_OPTIONS.includes(normalizedCategory) ? normalizedCategory : '';
  const top = normalizeJacketsItem(
    normalizeKnitwearItem(
      normalizeBagsItem(
        normalizeShoesItem(
          normalizeDressesItem(
            normalizeBottomsItem(
              normalizeTopsItem(
                normalizeAccessoriesItem({
                  category,
                  sub_category: tags.subCategory,
                  sleeve_length: tags.sleeveLength,
                  item_length: tags.itemLength,
                  fit: tags.fit,
                  pattern: tags.pattern,
                  rise: tags.rise,
                  heel_height: tags.heelHeight,
                  boot_length: tags.bootLength,
                  bag_size: tags.bagSize,
                }),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  const subCategory = category ? getValidSubCategory(category, top.sub_category || '') : '';
  const colors = Array.from(
    new Set(
      (Array.isArray(tags.colors) ? tags.colors : [])
        .map((color) => getValidOption(COLOR_VALUES, color))
        .filter(Boolean),
    ),
  );
  const normalizedFit = normalizeFit(tags.fit || '') || '';

  return {
    category,
    subCategory,
    colors,
    pattern: category ? getValidPattern(category, subCategory, top.pattern || '') : '',
    fit:
      category && categoryHasFit(category)
        ? getValidFit(category, subCategory, top.fit || normalizedFit)
        : '',
    sleeveLength:
      category && itemTypeHasSleeveLength(category, subCategory)
        ? getValidSleeveLength(category, top.sleeve_length || '', subCategory)
        : '',
    itemLength: category ? getValidItemLength(category, subCategory, top.item_length || '') : '',
    style: getValidOption(STYLE_OPTIONS, tags.style || ''),
    season: getValidOption(SEASON_OPTIONS, tags.season || ''),
    ...(category === 'bottoms'
      ? { rise: getValidRise(category, subCategory, top.rise || '') || undefined }
      : {}),
    ...(category === 'shoes'
      ? {
          heelHeight: getValidHeelHeight(category, subCategory, top.heel_height || '') || undefined,
        }
      : {}),
    ...(category === 'shoes' && subCategory === 'Boots'
      ? {
          bootLength: getValidBootLength(category, subCategory, top.boot_length || '') || undefined,
        }
      : {}),
    ...(category === 'bags' && subCategory === 'Handbag / Shoulder Bag'
      ? { bagSize: getValidBagSize(category, subCategory, top.bag_size || '') || undefined }
      : {}),
  };
}

type TaxonomyItem = Parameters<typeof normalizeTopsItem>[0] &
  Parameters<typeof normalizeBottomsItem>[0] &
  Parameters<typeof normalizeDressesItem>[0] &
  Parameters<typeof normalizeKnitwearItem>[0] &
  Parameters<typeof normalizeJacketsItem>[0] &
  Parameters<typeof normalizeShoesItem>[0] &
  Parameters<typeof normalizeBagsItem>[0] &
  Parameters<typeof normalizeAccessoriesItem>[0];

/** Apply every category's approved alias mapping. Returns a new object. */
export function normalizeItemTaxonomy<T extends TaxonomyItem>(item: T): T {
  return normalizeJacketsItem(
    normalizeKnitwearItem(
      normalizeBagsItem(
        normalizeShoesItem(
          normalizeDressesItem(
            normalizeBottomsItem(normalizeTopsItem(normalizeAccessoriesItem(item))),
          ),
        ),
      ),
    ),
  );
}

/** Fields that are no longer part of the taxonomy and are never kept on an item. */
const OBSOLETE_ITEM_FIELDS = [
  'shoulder_neck_style',
  'shoulderNeckStyle',
  'texture_material',
  'textureMaterial',
  'shoe_type',
];
const LEGACY_ARCHIVE_FIELD = /^legacy_[a-z]+_attributes$/;

/**
 * Remove obsolete fields, map old values through the approved aliases and drop
 * every taxonomy attribute that is not valid for the item's category and type.
 * Identity, images, favorites, notes, colors, style and season are untouched.
 * Idempotent: cleaning an already clean item returns an equal item.
 */
export function cleanupWardrobeItem(item: ClothingItem): ClothingItem {
  const source = { ...item } as ClothingItem & Record<string, unknown>;
  const category = normalizeCategory(typeof item.category === 'string' ? item.category : '');
  // Migration only: shorts whose obsolete texture said denim map to the approved
  // "denim shorts" alias before the texture field is discarded.
  const legacyTexture = source.texture_material;
  if (
    category === 'bottoms' &&
    source.sub_category?.trim().toLowerCase() === 'shorts' &&
    Array.isArray(legacyTexture) &&
    legacyTexture.some(
      (value) => typeof value === 'string' && value.trim().toLowerCase() === 'denim',
    )
  ) {
    source.sub_category = 'denim shorts';
  }
  // Normalize before dropping obsolete fields: legacy shoe_type still maps to a shoe type.
  const normalized = normalizeItemTaxonomy({ ...source, category });
  const result = { ...source, category } as ClothingItem & Record<string, unknown>;
  for (const key of Object.keys(result)) {
    if (OBSOLETE_ITEM_FIELDS.includes(key) || LEGACY_ARCHIVE_FIELD.test(key)) delete result[key];
  }
  const subCategory = getValidSubCategory(category, normalized.sub_category ?? '');
  const attributes: Record<string, string> = {
    sub_category: subCategory,
    pattern: getValidPattern(category, subCategory, normalized.pattern ?? ''),
    fit: categoryHasFit(category) ? getValidFit(category, subCategory, normalized.fit ?? '') : '',
    sleeve_length: itemTypeHasSleeveLength(category, subCategory)
      ? getValidSleeveLength(category, normalized.sleeve_length ?? '', subCategory)
      : '',
    item_length: getValidItemLength(category, subCategory, normalized.item_length ?? ''),
    rise: getValidRise(category, subCategory, normalized.rise ?? ''),
    heel_height: getValidHeelHeight(category, subCategory, normalized.heel_height ?? ''),
    boot_length: getValidBootLength(category, subCategory, normalized.boot_length ?? ''),
    bag_size: getValidBagSize(category, subCategory, normalized.bag_size ?? ''),
  };
  for (const [key, value] of Object.entries(attributes)) {
    if (value) result[key] = value;
    else delete result[key];
  }
  return result;
}

/** Clean a list of items and report whether anything changed. */
export function cleanupWardrobeItems(items: ClothingItem[]): {
  items: ClothingItem[];
  changed: boolean;
} {
  let changed = false;
  const cleaned = items.map((item) => {
    const next = cleanupWardrobeItem(item);
    if (JSON.stringify(next) !== JSON.stringify(item)) changed = true;
    return next;
  });
  return { items: cleaned, changed };
}

// LocalStorage keys
const ITEMS_KEY = 'wardrobe_items';
// Untouched copy of the wardrobe from before the first taxonomy cleanup.
// Written once and never overwritten, so old values can still be recovered.
const ITEMS_BEFORE_CLEANUP_KEY = 'wardrobe_items_before_cleanup';
const OUTFITS_KEY = 'wardrobe_outfits';

export function normalizeCategory(category: string): Category {
  const normalized = category.toLowerCase().trim();

  if (
    normalized === 'outerwear' ||
    normalized === 'jackets & coats' ||
    normalized === 'jackets and coats'
  ) {
    return 'jackets-coats';
  }

  if (normalized === 'knitwear and sweatshirts' || normalized === 'knitwear & sweatshirts') {
    return 'knitwear';
  }

  if (normalized === 'dresses & jumpsuits' || normalized === 'dresses and jumpsuits') {
    return 'dresses';
  }

  return normalized as Category;
}

export function getCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    tops: 'Tops',
    bottoms: 'Bottoms',
    dresses: 'Dresses & Jumpsuits',
    knitwear: 'Knitwear & Sweatshirts',
    'jackets-coats': 'Jackets & Coats',
    outerwear: 'Jackets & Coats',
    shoes: 'Shoes',
    bags: 'Bags',
    accessories: 'Accessories',
  };

  return labels[category] || category;
}

export function normalizeFit(
  fit?: string,
  _category?: Category | '',
  _subCategory?: string,
): string | undefined {
  void _category;
  void _subCategory;
  return fit?.toLowerCase() === 'fitted' ? 'slim' : fit;
}

export function normalizeHeelHeight(height?: string): string {
  return normalizeShoeHeelHeight(height);
}

// Helper to generate unique IDs
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// LocalStorage operations for items
function getStoredItems(): ClothingItem[] {
  let raw: string | null;
  let stored: ClothingItem[];
  try {
    raw = localStorage.getItem(ITEMS_KEY);
    stored = JSON.parse(raw || '[]') as ClothingItem[];
  } catch (error) {
    console.error('Error loading items from localStorage:', error);
    return [];
  }
  if (!Array.isArray(stored)) return [];
  const { items, changed } = cleanupWardrobeItems(stored);
  // Persist the cleanup once; later reads find nothing to change.
  if (changed) {
    try {
      if (raw !== null && localStorage.getItem(ITEMS_BEFORE_CLEANUP_KEY) === null) {
        localStorage.setItem(ITEMS_BEFORE_CLEANUP_KEY, raw);
      }
    } catch (error) {
      // Without a backup, do not rewrite the stored wardrobe here.
      console.error('Error backing up items before cleanup:', error);
      return items;
    }
    saveLocalItems(items);
  }
  return items;
}

export function getLocalItems(): ClothingItem[] {
  return getStoredItems();
}

export function saveLocalItems(items: ClothingItem[]): void {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(cleanupWardrobeItems(items).items));
  } catch (error) {
    console.error('Error saving items to localStorage:', error);
    throw error;
  }
}

export function addLocalItem(item: Omit<ClothingItem, 'id' | 'created_at'>): ClothingItem {
  const items = getStoredItems();
  const newItem = cleanupWardrobeItem({
    ...item,
    id: generateId(),
    created_at: new Date().toISOString(),
  });
  items.unshift(newItem); // Add to beginning for newest first
  saveLocalItems(items);
  return newItem;
}

export function updateLocalItem(id: string, updates: Partial<ClothingItem>): ClothingItem | null {
  const items = getStoredItems();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) {
    console.error('Item not found:', id);
    return null;
  }
  items[index] = cleanupWardrobeItem({ ...items[index], ...updates });
  saveLocalItems(items);
  return items[index];
}

export function deleteLocalItem(id: string): boolean {
  const items = getStoredItems();
  const filteredItems = items.filter((item) => item.id !== id);
  if (filteredItems.length === items.length) {
    console.error('Item not found for deletion:', id);
    return false;
  }
  saveLocalItems(filteredItems);
  return true;
}

// LocalStorage operations for outfits
export function getLocalOutfits(): Outfit[] {
  try {
    const data = localStorage.getItem(OUTFITS_KEY);
    return data ? JSON.parse(data) : [];
  } catch (error) {
    console.error('Error loading outfits from localStorage:', error);
    return [];
  }
}

export function saveLocalOutfits(outfits: Outfit[]): void {
  try {
    localStorage.setItem(OUTFITS_KEY, JSON.stringify(outfits));
  } catch (error) {
    console.error('Error saving outfits to localStorage:', error);
    throw error;
  }
}

export function addLocalOutfit(
  name: string,
  occasion: Occasion,
  season: Season,
  itemIds: string[],
  layouts: Record<
    string,
    { x: number; y: number; scale: number; zIndex: number; rotation: number }
  > = {},
  snapshots: Record<string, { imageRef: string; category: Category }> = {},
): Outfit {
  const outfits = getLocalOutfits();
  const newOutfit: Outfit = {
    id: generateId(),
    user_id: null,
    name,
    occasion,
    season,
    created_at: new Date().toISOString(),
    outfit_items: itemIds.map((clothing_item_id, position) => {
      const layout = layouts[clothing_item_id];
      const snapshot = snapshots[clothing_item_id];
      return {
        id: generateId(),
        outfit_id: '', // Will be set after creation
        clothing_item_id,
        position,
        ...(layout ? layout : {}),
        ...(snapshot
          ? { snapshot_image_ref: snapshot.imageRef, snapshot_category: snapshot.category }
          : {}),
      };
    }),
  };
  // Update outfit_items with the correct outfit_id
  newOutfit.outfit_items = newOutfit.outfit_items!.map((oi) => ({
    ...oi,
    outfit_id: newOutfit.id,
  }));
  outfits.unshift(newOutfit);
  saveLocalOutfits(outfits);
  return newOutfit;
}

export function updateLocalOutfit(
  id: string,
  name: string,
  occasion: Occasion,
  season: Season,
  itemIds: string[],
  layouts: Record<
    string,
    { x: number; y: number; scale: number; zIndex: number; rotation: number }
  > = {},
  snapshots: Record<string, { imageRef: string; category: Category }> = {},
): Outfit | null {
  const outfits = getLocalOutfits();
  const index = outfits.findIndex((outfit) => outfit.id === id);
  if (index === -1) return null;

  const existing = outfits[index];
  const existingItems = new Map(
    (existing.outfit_items ?? []).map((outfitItem) => [outfitItem.clothing_item_id, outfitItem]),
  );
  const updated: Outfit = {
    ...existing,
    name,
    occasion,
    season,
    outfit_items: itemIds.map((clothing_item_id, position) => {
      const previous = existingItems.get(clothing_item_id);
      const layout = layouts[clothing_item_id];
      const snapshot = snapshots[clothing_item_id];
      return {
        id: previous?.id ?? generateId(),
        outfit_id: id,
        clothing_item_id,
        position,
        ...(layout ?? {}),
        ...(snapshot
          ? { snapshot_image_ref: snapshot.imageRef, snapshot_category: snapshot.category }
          : previous?.snapshot_image_ref && previous.snapshot_category
            ? {
                snapshot_image_ref: previous.snapshot_image_ref,
                snapshot_category: previous.snapshot_category,
              }
            : {}),
      };
    }),
  };

  outfits[index] = updated;
  saveLocalOutfits(outfits);
  return updated;
}

export function deleteLocalOutfit(id: string): boolean {
  const outfits = getLocalOutfits();
  const filteredOutfits = outfits.filter((outfit) => outfit.id !== id);
  if (filteredOutfits.length === outfits.length) {
    console.error('Outfit not found for deletion:', id);
    return false;
  }
  saveLocalOutfits(filteredOutfits);
  return true;
}
