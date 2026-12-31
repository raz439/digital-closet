// The My Style tab's photos (/style-photos): the outfit of each day, and looks the user
// loves. They are for the recommendation system.

import { ApiError, apiRequest } from './api';

export interface StylePhoto {
  id: string;
  /** The day of an outfit (YYYY-MM-DD), or null for a loved look. */
  day: string | null;
  note: string | null;
  sent_to_closet: boolean;
  image_url: string;
  preview_url: string;
}

/** The user's own calendar day, `daysAgo` days before today, as YYYY-MM-DD. */
export function dayKey(daysAgo = 0): string {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** The outfits from this day on, newest first. */
export async function fetchWornPhotos(start: string): Promise<StylePhoto[]> {
  return (await apiRequest<{ data: StylePhoto[] }>(`/style-photos/?kind=worn&start=${start}`)).data;
}

export async function fetchLovedLooks(): Promise<StylePhoto[]> {
  return (await apiRequest<{ data: StylePhoto[] }>('/style-photos/?kind=loved')).data;
}

/** Save an outfit when `day` is given, or else a loved look. */
export async function addStylePhoto(file: File, day?: string): Promise<StylePhoto> {
  const query = day ? `kind=worn&day=${day}` : 'kind=loved';
  try {
    return await apiRequest<StylePhoto>(`/style-photos/?${query}`, { file });
  } catch (error) {
    if (error instanceof ApiError && error.fields.file) {
      throw new Error(error.fields.file, { cause: error });
    }
    throw error;
  }
}

export function updateStylePhoto(
  id: string,
  change: { note: string | null } | { sent_to_closet: boolean },
): Promise<StylePhoto> {
  return apiRequest<StylePhoto>(`/style-photos/${id}`, { method: 'PATCH', json: change });
}

export async function deleteStylePhoto(id: string): Promise<void> {
  await apiRequest(`/style-photos/${id}`, { method: 'DELETE' });
}

/** The saved photo as a file, to send it on to the photo pipeline. */
export async function downloadStylePhoto(photo: StylePhoto): Promise<File> {
  const response = await fetch(photo.image_url);
  if (!response.ok) throw new Error('Could not open this photo. Reload the page and try again.');
  const image = await response.blob();
  return new File([image], `Outfit of ${photo.day}`, { type: image.type });
}
