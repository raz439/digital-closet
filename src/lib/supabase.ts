// Types for wardrobe application
// Note: Using localStorage instead of Supabase for local persistence

export type Category = 'tops' | 'bottoms' | 'dresses' | 'knitwear' | 'jackets-coats' | 'shoes' | 'bags' | 'accessories' | 'outerwear';
export type Style = 'casual' | 'basic' | 'elegant' | 'classic' | 'sporty' | 'streetwear' | 'going out' | 'girly' | 'romantic' | 'minimal' | 'business' | 'bohemian' | 'edgy' | 'cozy' | 'beachy';
export type Season = 'spring' | 'summer' | 'fall' | 'winter' | 'all year';
export type Occasion = 'casual' | 'work' | 'party' | 'date' | 'travel';

export const CATEGORY_OPTIONS: Category[] = ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats', 'shoes', 'bags', 'accessories'];
export const STYLE_OPTIONS: Style[] = ['casual', 'basic', 'elegant', 'classic', 'sporty', 'streetwear', 'going out', 'girly', 'romantic', 'minimal', 'business', 'bohemian', 'edgy', 'cozy', 'beachy'];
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
  tops: ['T-Shirt', 'Tank Top', 'Strapless', 'Blouse', 'Bodysuit', 'Button-Up Shirt', 'Other'],
  bottoms: ['Jeans', 'Pants', 'Skirt', 'Leggings', 'Other'],
  dresses: ['Dress', 'Jumpsuit', 'Other'],
  knitwear: ['Sweater', 'Sweatshirt', 'Hoodie', 'Cardigan', 'Knit Vest', 'Other'],
  'jackets-coats': ['Jacket', 'Blazer', 'Coat', 'Trench Coat', 'Leather Jacket', 'Denim Jacket', 'Other'],
  shoes: ['Sneakers', 'Sandals', 'Heels', 'Ballet Flats', 'Boots', 'Loafers', 'Flip Flops', 'Other'],
  bags: ['Shoulder Bag', 'Tote Bag', 'Backpack', 'Clutch', 'Crossbody Bag', 'Other'],
  accessories: ['Belt', 'Scarf', 'Hat', 'Sunglasses', 'Jewelry', 'Watch', 'Hair Accessories', 'Gloves & Socks', 'Other'],
};

export function getTypeOptions(category: Category | ''): string[] {
  const categoryKey = category.trim().toLowerCase();
  return categoryKey ? TYPE_OPTIONS_BY_CATEGORY[categoryKey] ?? [] : [];
}

export function getValidSubCategory(category: Category | '', subCategory: string): string {
  const normalizedType = subCategory.trim().toLowerCase();
  if (!subCategory) return '';
  return getTypeOptions(category).find((option) => option.toLowerCase() === normalizedType) ?? '';
}

export const FIT_OPTIONS = ['slim', 'regular', 'loose', 'oversized', 'flowy', 'tailored'];
export const SLEEVE_OPTIONS = ['sleeveless', 'thin straps', 'halter', 'short sleeve', 'half sleeve', 'long sleeve', 'strapless', 'one shoulder'];
const KNITWEAR_SLEEVE_OPTIONS = ['sleeveless', 'short sleeve', 'half sleeve', '3/4 sleeve', 'long sleeve'];
export const HEEL_HEIGHT_OPTIONS = ['flat', 'low heel', 'mid heel', 'high heel', 'platform'];

const PANTS_PATTERN_OPTIONS = ['solid', 'stripes', 'ripped', 'other'];
const SKIRT_PATTERN_OPTIONS = ['solid', 'stripes', 'floral', 'plaid', 'animal print', 'graphic', 'polka dots', 'sequins / glitter', 'lace', 'denim', 'other'];
const BROAD_PATTERN_OPTIONS = ['solid', 'stripes', 'floral', 'plaid', 'animal print', 'graphic', 'polka dots', 'sequins / glitter', 'lace', 'knit / ribbed', 'denim', 'other'];
const SIMPLE_PATTERN_OPTIONS = ['solid', 'animal print', 'sequins / glitter', 'other'];
const PANT_LENGTH_OPTIONS = ['short', 'knee length', '3/4 length', 'ankle length', 'full length'];
const SKIRT_DRESS_LENGTH_OPTIONS = ['mini', 'midi', 'maxi'];
const TOP_LENGTH_OPTIONS = ['cropped', 'regular', 'long'];
const PANT_TYPES = ['pants', 'jeans', 'leggings', 'tailored pants'];

function normalizeOption(value: string): string {
  return value.trim().toLowerCase();
}

export function getPatternOptions(category: Category | '', subCategory: string): string[] {
  const type = normalizeOption(subCategory);
  if (category === 'bottoms') {
    if (type === 'skirt') return SKIRT_PATTERN_OPTIONS;
    if (type === 'shorts' || PANT_TYPES.includes(type)) return PANTS_PATTERN_OPTIONS;
    return [];
  }
  if (['tops', 'dresses', 'knitwear', 'jackets-coats'].includes(category)) return BROAD_PATTERN_OPTIONS;
  if (['shoes', 'bags', 'accessories'].includes(category)) return SIMPLE_PATTERN_OPTIONS;
  return [];
}

export function getItemLengthOptions(category: Category | '', subCategory: string): string[] {
  const type = normalizeOption(subCategory);
  if (category === 'tops' && type === 'bodysuit') return [];
  if (category === 'dresses') {
    if (type === 'jumpsuit') return PANT_LENGTH_OPTIONS;
    if (type === 'dress') return SKIRT_DRESS_LENGTH_OPTIONS;
    return [];
  }
  if (['tops', 'knitwear', 'jackets-coats'].includes(category)) return TOP_LENGTH_OPTIONS;
  if (category !== 'bottoms') return [];
  if (type === 'skirt') return SKIRT_DRESS_LENGTH_OPTIONS;
  if (PANT_TYPES.includes(type)) return PANT_LENGTH_OPTIONS;
  return [];
}

function getValidOption(options: string[], value: string): string {
  const normalized = normalizeOption(value);
  return options.find((option) => normalizeOption(option) === normalized) ?? '';
}

export function getValidPattern(category: Category | '', subCategory: string, pattern: string): string {
  const aliases: Record<string, string> = {
    striped: 'stripes',
    dots: 'polka dots',
    geometric: 'graphic',
  };
  const normalized = normalizeOption(pattern);
  return getValidOption(getPatternOptions(category, subCategory), aliases[normalized] ?? pattern);
}

export function getValidItemLength(category: Category | '', subCategory: string, length: string): string {
  return getValidOption(getItemLengthOptions(category, subCategory), length);
}

export function categoryHasFit(category: Category | ''): boolean {
  return ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(category);
}

export function categoryHasSleeves(category: Category | ''): boolean {
  return ['tops', 'dresses', 'knitwear'].includes(category);
}

export function itemTypeHasSleeveLength(category: Category | '', subCategory: string): boolean {
  return categoryHasSleeves(category) && normalizeOption(subCategory) !== 'strapless';
}

export function getSleeveOptions(category: Category | ''): string[] {
  if (category === 'knitwear') return KNITWEAR_SLEEVE_OPTIONS;
  return categoryHasSleeves(category) ? SLEEVE_OPTIONS : [];
}

export function getValidSleeveLength(category: Category | '', sleeveLength: string): string {
  return getValidOption(getSleeveOptions(category), sleeveLength);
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
}

export function normalizeAITags(tags: AITags): AITags {
  const normalizedCategory = normalizeCategory(tags.category || '');
  const category = CATEGORY_OPTIONS.includes(normalizedCategory) ? normalizedCategory : '';
  const subCategory = category ? getValidSubCategory(category, tags.subCategory || '') : '';
  const colors = Array.from(new Set(
    (Array.isArray(tags.colors) ? tags.colors : [])
      .map((color) => getValidOption(COLOR_VALUES, color))
      .filter(Boolean)
  ));
  const normalizedFit = normalizeFit(tags.fit || '') || '';

  return {
    category,
    subCategory,
    colors,
    pattern: category ? getValidPattern(category, subCategory, tags.pattern || '') : '',
    fit: category && categoryHasFit(category) ? getValidOption(FIT_OPTIONS, normalizedFit) : '',
    sleeveLength: category && itemTypeHasSleeveLength(category, subCategory)
      ? getValidSleeveLength(category, tags.sleeveLength || '')
      : '',
    itemLength: category ? getValidItemLength(category, subCategory, tags.itemLength || '') : '',
    style: getValidOption(STYLE_OPTIONS, tags.style || ''),
    season: getValidOption(SEASON_OPTIONS, tags.season || ''),
  };
}

// LocalStorage keys
const ITEMS_KEY = 'wardrobe_items';
const OUTFITS_KEY = 'wardrobe_outfits';

export function normalizeCategory(category: string): Category {
  const normalized = category.toLowerCase().trim();

  if (normalized === 'outerwear' || normalized === 'jackets & coats' || normalized === 'jackets and coats') {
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

export function normalizeFit(fit?: string): string | undefined {
  return fit?.toLowerCase() === 'fitted' ? 'slim' : fit;
}

export function normalizeHeelHeight(height?: string): string {
  const normalized = height?.trim().toLowerCase() || '';
  if (normalized === 'low') return 'low heel';
  if (normalized === 'mid') return 'mid heel';
  if (normalized === 'high') return 'high heel';
  return HEEL_HEIGHT_OPTIONS.includes(normalized) ? normalized : '';
}

// Helper to generate unique IDs
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// LocalStorage operations for items
export function getLocalItems(): ClothingItem[] {
  try {
    const data = localStorage.getItem(ITEMS_KEY);
    if (!data) return [];

    const items = JSON.parse(data) as ClothingItem[];
    let changed = false;
    const normalizedItems = items.map((item) => {
      const normalizedCategory = normalizeCategory(item.category);
      const normalizedFit = normalizeFit(item.fit);
      if (normalizedCategory !== item.category || normalizedFit !== item.fit) {
        changed = true;
        return { ...item, category: normalizedCategory, fit: normalizedFit };
      }
      return item;
    });

    if (changed) {
      saveLocalItems(normalizedItems);
    }

    return normalizedItems;
  } catch (error) {
    console.error('Error loading items from localStorage:', error);
    return [];
  }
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
  const items = getLocalItems();
  const newItem: ClothingItem = {
    ...item,
    category: normalizeCategory(item.category),
    fit: normalizeFit(item.fit),
    id: generateId(),
    created_at: new Date().toISOString(),
  };
  items.unshift(newItem); // Add to beginning for newest first
  saveLocalItems(items);
  return newItem;
}

export function updateLocalItem(id: string, updates: Partial<ClothingItem>): ClothingItem | null {
  const items = getLocalItems();
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) {
    console.error('Item not found:', id);
    return null;
  }
  items[index] = {
    ...items[index],
    ...updates,
    category: updates.category ? normalizeCategory(updates.category) : items[index].category,
    fit: normalizeFit(updates.fit ?? items[index].fit),
  };
  saveLocalItems(items);
  return items[index];
}

export function deleteLocalItem(id: string): boolean {
  const items = getLocalItems();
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
  layouts: Record<string, { x: number; y: number; scale: number; zIndex: number; rotation: number }> = {},
  snapshots: Record<string, { imageRef: string; category: Category }> = {}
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
  layouts: Record<string, { x: number; y: number; scale: number; zIndex: number; rotation: number }> = {},
  snapshots: Record<string, { imageRef: string; category: Category }> = {}
): Outfit | null {
  const outfits = getLocalOutfits();
  const index = outfits.findIndex((outfit) => outfit.id === id);
  if (index === -1) return null;

  const existing = outfits[index];
  const existingItems = new Map(
    (existing.outfit_items ?? []).map((outfitItem) => [outfitItem.clothing_item_id, outfitItem])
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
