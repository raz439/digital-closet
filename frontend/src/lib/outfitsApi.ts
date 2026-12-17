// Saved looks (/outfits) and the look calendar (/calendar), saved in the backend.
// Deleting a garment removes it from its looks on the server; the looks stay.

import { apiRequest } from './api';
import type { OutfitCanvasLayout } from './outfitLayout';
import type { Occasion, Outfit, Season } from './wardrobe';

const PAGE_SIZE = 100;

interface ServerOutfitItem {
  clothing_item_id: string;
  position: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  z_index: number;
}

interface ServerOutfit {
  id: string;
  name: string;
  occasion: Occasion;
  season: Season;
  created_at: string;
  items: ServerOutfitItem[];
}

export interface CalendarEntry {
  id: string;
  outfit_id: string;
  /** The day as YYYY-MM-DD. */
  day: string;
}

/** What the look builder saves: the pieces in order, each with its canvas place. */
export interface OutfitInput {
  name: string;
  occasion: Occasion;
  season: Season;
  pieces: { itemId: string; layout: OutfitCanvasLayout }[];
}

function toServer(outfit: OutfitInput) {
  return {
    name: outfit.name,
    occasion: outfit.occasion,
    season: outfit.season,
    items: outfit.pieces.map(({ itemId, layout }) => ({
      clothing_item_id: itemId,
      x: layout.x,
      y: layout.y,
      scale: layout.scale,
      rotation: layout.rotation,
      z_index: layout.zIndex,
    })),
  };
}

function fromServer(outfit: ServerOutfit): Outfit {
  return {
    id: outfit.id,
    user_id: null,
    name: outfit.name,
    occasion: outfit.occasion,
    season: outfit.season,
    created_at: outfit.created_at,
    outfit_items: outfit.items.map((item) => ({
      id: item.clothing_item_id,
      outfit_id: outfit.id,
      clothing_item_id: item.clothing_item_id,
      position: item.position,
      x: item.x,
      y: item.y,
      scale: item.scale,
      rotation: item.rotation,
      zIndex: item.z_index,
    })),
  };
}

export async function fetchOutfits(): Promise<Outfit[]> {
  const outfits: Outfit[] = [];
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = await apiRequest<{ data: ServerOutfit[]; count: number }>(
      `/outfits/?skip=${skip}&limit=${PAGE_SIZE}`,
    );
    outfits.push(...page.data.map(fromServer));
    if (page.data.length < PAGE_SIZE || outfits.length >= page.count) return outfits;
  }
}

export async function createOutfit(outfit: OutfitInput): Promise<Outfit> {
  return fromServer(await apiRequest<ServerOutfit>('/outfits/', { json: toServer(outfit) }));
}

/** Save the whole look again; its pieces are replaced. */
export async function updateOutfit(id: string, outfit: OutfitInput): Promise<Outfit> {
  return fromServer(
    await apiRequest<ServerOutfit>(`/outfits/${id}`, { method: 'PUT', json: toServer(outfit) }),
  );
}

export async function deleteOutfit(id: string): Promise<void> {
  await apiRequest(`/outfits/${id}`, { method: 'DELETE' });
}

export async function fetchCalendar(): Promise<CalendarEntry[]> {
  return (await apiRequest<{ data: CalendarEntry[] }>('/calendar/')).data;
}

export function addCalendarEntry(outfitId: string, day: string): Promise<CalendarEntry> {
  return apiRequest<CalendarEntry>('/calendar/', { json: { outfit_id: outfitId, day } });
}

export async function deleteCalendarEntry(id: string): Promise<void> {
  await apiRequest(`/calendar/${id}`, { method: 'DELETE' });
}
