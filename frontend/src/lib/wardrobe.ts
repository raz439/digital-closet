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
import { ACCESSORY_TYPES, getAccessoryPatternOptions } from './accessoriesTaxonomy';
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
  TOP_TEXTURE_MATERIAL_OPTIONS,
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
export const SLEEVE_OPTIONS = [
  'sleeveless',
  'thin straps',
  'halter',
  'short sleeve',
  'half sleeve',
  'long sleeve',
  'strapless',
  'one shoulder',
];
export const HEEL_HEIGHT_OPTIONS = GENERAL_SHOE_HEEL_HEIGHT_OPTIONS;

function normalizeOption(value: string): string {
  return value.trim().toLowerCase();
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
  if (['tops', 'dresses', 'knitwear', 'jackets-coats'].includes(category)) {
    aliases.graphic = 'graphic / printed';
    aliases.printed = 'graphic / printed';
    aliases.geometric = 'graphic / printed';
  }
  if (category === 'bottoms' && subCategory.toLowerCase() === 'sweatpants') {
    aliases.graphic = 'graphic / printed';
    aliases.printed = 'graphic / printed';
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
  return categoryHasSleeves(category) ? SLEEVE_OPTIONS : [];
}

export function getValidSleeveLength(
  category: Category | '',
  sleeveLength: string,
  subCategory = '',
): string {
  return getValidOption(getSleeveOptions(category, subCategory), sleeveLength);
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
export function getShoulderNeckOptions(category: Category | '', subCategory: string): string[] {
  if (category === 'dresses') return getDressTypeRules(subCategory).shoulders;
  return category === 'tops' ? getTopTypeRules(subCategory).shoulders : [];
}
export function getValidShoulderNeckStyle(
  category: Category | '',
  subCategory: string,
  value: string,
): string {
  return getValidOption(getShoulderNeckOptions(category, subCategory), value);
}
export function getTextureMaterialOptions(category: Category | '', subCategory = ''): string[] {
  if (category === 'bottoms') return getBottomTypeRules(subCategory).textures;
  if (category === 'dresses') return getDressTypeRules(subCategory).textures;
  return category === 'tops' ? TOP_TEXTURE_MATERIAL_OPTIONS : [];
}
export function getValidTextureMaterials(
  category: Category | '',
  values: string[],
  subCategory = '',
): string[] {
  return [
    ...new Set(
      values
        .map((value) => getValidOption(getTextureMaterialOptions(category, subCategory), value))
        .filter(Boolean),
    ),
  ];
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
  shoulder_neck_style?: string;
  texture_material?: string[];
  legacy_top_attributes?: Record<string, string>;
  rise?: string;
  legacy_bottom_attributes?: Record<string, string | string[]>;
  legacy_dress_attributes?: Record<string, string | string[]>;
  legacy_shoe_attributes?: Record<string, string>;
  legacy_bag_attributes?: Record<string, string>;
  legacy_jackets_attributes?: Record<string, string>;
  legacy_knitwear_attributes?: Record<string, string>;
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
  shoulderNeckStyle?: string;
  textureMaterial?: string[];
  rise?: string;
  heelHeight?: string;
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
              normalizeTopsItem({
                category,
                sub_category: tags.subCategory,
                sleeve_length: tags.sleeveLength,
                item_length: tags.itemLength,
                fit: tags.fit,
                pattern: tags.pattern,
                shoulder_neck_style: tags.shoulderNeckStyle,
                texture_material: tags.textureMaterial,
                rise: tags.rise,
                heel_height: tags.heelHeight,
              }),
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
    ...(category === 'tops'
      ? { shoulderNeckStyle: top.shoulder_neck_style, textureMaterial: top.texture_material }
      : {}),
    ...(category === 'bottoms' ? { rise: top.rise, textureMaterial: top.texture_material } : {}),
    ...(category === 'dresses'
      ? { shoulderNeckStyle: top.shoulder_neck_style, textureMaterial: top.texture_material }
      : {}),
    ...(category === 'shoes' ? { heelHeight: top.heel_height } : {}),
  };
}

// LocalStorage keys
const ITEMS_KEY = 'wardrobe_items';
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
  try {
    return JSON.parse(localStorage.getItem(ITEMS_KEY) || '[]') as ClothingItem[];
  } catch (error) {
    console.error('Error loading items from localStorage:', error);
    return [];
  }
}

export function getLocalItems(): ClothingItem[] {
  return getStoredItems();
}

export function saveLocalItems(items: ClothingItem[]): void {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch (error) {
    console.error('Error saving items to localStorage:', error);
    throw error;
  }
}

export function addLocalItem(item: Omit<ClothingItem, 'id' | 'created_at'>): ClothingItem {
  const items = getStoredItems();
  const newItem: ClothingItem = {
    ...item,
    category: normalizeCategory(item.category),
    fit: normalizeFit(item.fit, normalizeCategory(item.category), item.sub_category),
    id: generateId(),
    created_at: new Date().toISOString(),
  };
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
  items[index] = {
    ...items[index],
    ...updates,
    category: updates.category ? normalizeCategory(updates.category) : items[index].category,
    fit: Object.prototype.hasOwnProperty.call(updates, 'fit')
      ? normalizeFit(
          updates.fit,
          updates.category ? normalizeCategory(updates.category) : items[index].category,
          updates.sub_category ?? items[index].sub_category,
        )
      : items[index].fit,
  };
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
