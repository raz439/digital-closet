// Closet items and their photos, saved in the backend (/items). The backend
// answers each item with short-lived signed links to its images.

import { apiRequest } from './api';
import { resolveImageDataForSnapshot } from './imageStorage';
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

const PAGE_SIZE = 100;

export interface ServerItem {
  id: string;
  name: string;
  category: string;
  type: string | null;
  colors: string[];
  styles: string[];
  seasons: string[];
  details: Record<string, string>;
  favorite: boolean;
  archived: boolean;
  brand: string | null;
  notes: string | null;
  created_at: string;
  image_urls: { photo?: string; cutout?: string; preview?: string };
}

function asList<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).filter(Boolean);
}

/** The backend's version of an item: canonical taxonomy values only. */
export function toServer(item: Omit<ClothingItem, 'id' | 'created_at'>) {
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
    archived: clean.archived ?? false,
    brand: clean.brand?.trim() || null,
    notes: clean.notes?.trim() || null,
  };
}

export function fromServer(item: ServerItem): ClothingItem {
  const imageUrl = item.image_urls.cutout ?? item.image_urls.photo ?? '';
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
    archived: item.archived,
    brand: item.brand ?? '',
    notes: item.notes ?? '',
    created_at: item.created_at,
    image_url: imageUrl,
    preview_url: item.image_urls.preview ?? imageUrl,
    has_image: Boolean(imageUrl),
  };
}

/**
 * Upload the image the closet shows for an item. It is saved as the item's
 * cutout, so a new image always replaces the one shown, even when the photo
 * still has its background.
 */
async function uploadImage(id: string, imageUrl: string): Promise<ServerItem> {
  const dataUrl = await resolveImageDataForSnapshot(imageUrl);
  const file = await (await fetch(dataUrl)).blob();
  return apiRequest<ServerItem>(`/items/${id}/image?kind=cutout`, { file });
}

export async function fetchItems(): Promise<ClothingItem[]> {
  const items: ClothingItem[] = [];
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = await apiRequest<{ data: ServerItem[]; count: number }>(
      `/items/?skip=${skip}&limit=${PAGE_SIZE}`,
    );
    items.push(...page.data.map(fromServer));
    if (page.data.length < PAGE_SIZE || items.length >= page.count) return items;
  }
}

/** Add an item, then its image; if the image fails, remove the item again. */
export async function createItem(item: Omit<ClothingItem, 'id' | 'created_at'>) {
  const saved = await apiRequest<ServerItem>('/items/', { json: toServer(item) });
  if (!item.image_url) return fromServer(saved);
  try {
    return fromServer(await uploadImage(saved.id, item.image_url));
  } catch (error) {
    await deleteItem(saved.id);
    throw error;
  }
}

/** Save an item's fields, and its image when the user picked a new one. */
export async function updateItem(item: ClothingItem): Promise<ClothingItem> {
  const saved = await apiRequest<ServerItem>(`/items/${item.id}`, {
    method: 'PATCH',
    json: toServer(item),
  });
  if (!item.image_url.startsWith('data:image/')) return fromServer(saved);
  return fromServer(await uploadImage(saved.id, item.image_url));
}

export async function setFavorite(id: string, favorite: boolean): Promise<void> {
  await apiRequest(`/items/${id}`, { method: 'PATCH', json: { favorite } });
}

export async function setArchived(id: string, archived: boolean): Promise<void> {
  await apiRequest(`/items/${id}`, { method: 'PATCH', json: { archived } });
}

export async function deleteItem(id: string): Promise<void> {
  await apiRequest(`/items/${id}`, { method: 'DELETE' });
}
