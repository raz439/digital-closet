// Closet items saved in the backend (/items). Photos are not stored by the
// backend until BE-5, so each item's image references stay in this browser,
// keyed by the item id.

import { apiRequest } from './api';
import { type ClothingItem, type Season, type Style, cleanupWardrobeItem } from './wardrobe';

const DETAIL_FIELDS = [
  'pattern',
  'fit',
  'sleeve_length',
  'item_length',
  'rise',
  'heel_height',
  'boot_length',
  'bag_size',
] as const;

/** Item fields kept only in this browser until the backend stores images. */
const LOCAL_FIELDS = [
  'image_url',
  'original_image_url',
  'high_quality_cutout_url',
  'background_removal_mode',
  'has_image',
  'product_url',
] as const;

const LOCAL_FIELDS_KEY = 'armoire_item_images';
const PAGE_SIZE = 100;

type LocalFields = Partial<Pick<ClothingItem, (typeof LOCAL_FIELDS)[number]>>;

interface ServerItem {
  id: string;
  name: string;
  category: string;
  type: string | null;
  colors: string[];
  styles: string[];
  seasons: string[];
  details: Record<string, string>;
  favorite: boolean;
  brand: string | null;
  notes: string | null;
  created_at: string;
}

function readLocalFields(): Record<string, LocalFields> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LOCAL_FIELDS_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, LocalFields>) : {};
  } catch {
    return {};
  }
}

function writeLocalFields(id: string, item: Partial<ClothingItem> | null): void {
  const all = readLocalFields();
  if (item) {
    const fields: LocalFields = {};
    for (const key of LOCAL_FIELDS) {
      if (item[key] !== undefined) Object.assign(fields, { [key]: item[key] });
    }
    all[id] = fields;
  } else {
    delete all[id];
  }
  localStorage.setItem(LOCAL_FIELDS_KEY, JSON.stringify(all));
}

function asList<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).filter(Boolean);
}

/** The backend's version of an item: canonical taxonomy values only. */
function toServer(item: Omit<ClothingItem, 'id' | 'created_at'>) {
  const clean = cleanupWardrobeItem({ ...item, id: '', created_at: '' });
  const details: Record<string, string> = {};
  for (const key of DETAIL_FIELDS) {
    if (clean[key]) details[key] = clean[key];
  }
  const colors = clean.colors?.length ? clean.colors : asList(clean.color);
  return {
    name: clean.name.trim(),
    category: clean.category,
    type: clean.sub_category || null,
    colors: [...new Set(colors)],
    styles: [...new Set(asList(clean.style))],
    seasons: [...new Set(asList(clean.season))],
    details: clean.sub_category ? details : {},
    favorite: clean.favorite,
    brand: clean.brand?.trim() || null,
    notes: clean.notes?.trim() || null,
  };
}

function fromServer(item: ServerItem, local: LocalFields = {}): ClothingItem {
  return {
    id: item.id,
    user_id: null,
    name: item.name,
    category: item.category as ClothingItem['category'],
    sub_category: item.type ?? '',
    color: item.colors[0] ?? '',
    colors: item.colors,
    style: item.styles as Style[],
    season: item.seasons as Season[],
    ...item.details,
    favorite: item.favorite,
    brand: item.brand ?? '',
    notes: item.notes ?? '',
    created_at: item.created_at,
    image_url: '',
    has_image: false,
    ...local,
  };
}

export async function fetchItems(): Promise<ClothingItem[]> {
  const local = readLocalFields();
  const items: ClothingItem[] = [];
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = await apiRequest<{ data: ServerItem[]; count: number }>(
      `/items/?skip=${skip}&limit=${PAGE_SIZE}`,
    );
    items.push(...page.data.map((item) => fromServer(item, local[item.id])));
    if (page.data.length < PAGE_SIZE || items.length >= page.count) return items;
  }
}

export async function createItem(item: Omit<ClothingItem, 'id' | 'created_at'>) {
  const saved = await apiRequest<ServerItem>('/items/', { json: toServer(item) });
  writeLocalFields(saved.id, item);
  return fromServer(saved, readLocalFields()[saved.id]);
}

export async function updateItem(item: ClothingItem): Promise<ClothingItem> {
  const saved = await apiRequest<ServerItem>(`/items/${item.id}`, {
    method: 'PATCH',
    json: toServer(item),
  });
  writeLocalFields(saved.id, item);
  return fromServer(saved, readLocalFields()[saved.id]);
}

export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  await apiRequest(`/items/${id}`, { method: 'PATCH', json: { favorite } });
}

export async function deleteItem(id: string): Promise<void> {
  await apiRequest(`/items/${id}`, { method: 'DELETE' });
  writeLocalFields(id, null);
}
