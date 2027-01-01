// Photos sent to the backend's pipeline, and the drafts it answers with: one for
// each garment found. A draft joins the closet only when the user approves it.

import { ApiError, apiRequest } from './api';
import { fromServer, type ServerItem, toServer } from './closetApi';
import type { ClothingItem } from './wardrobe';

export interface PhotoJob {
  id: string;
  status: 'queued' | 'processing' | 'ready_for_review' | 'failed';
  error: string | null;
  draft_ids: string[];
}

/** The draft in the closet's own shape, so the same form can edit both. */
export interface Draft {
  id: string;
  item: ClothingItem;
  warnings: string[];
  /** Every image made for the piece, oldest first. Empty for older drafts. */
  images: string[];
  /** Which of them goes into the closet, from 0. */
  imageNumber: number;
  canMakeImage: boolean;
}

interface ServerDraft {
  id: string;
  values: Partial<Omit<ServerItem, 'id' | 'image_urls' | 'created_at'>>;
  warnings: string[];
  image_url: string | null;
  image_urls: string[];
  image_number: number;
  can_make_image: boolean;
  created_at: string;
}

function toDraft(draft: ServerDraft): Draft {
  const { values } = draft;
  return {
    id: draft.id,
    warnings: draft.warnings,
    images: draft.image_urls,
    imageNumber: draft.image_number,
    canMakeImage: draft.can_make_image,
    item: fromServer({
      id: draft.id,
      name: values.name ?? '',
      category: values.category ?? '',
      type: values.type ?? null,
      colors: values.colors ?? [],
      styles: values.styles ?? [],
      seasons: values.seasons ?? [],
      details: values.details ?? {},
      favorite: values.favorite ?? false,
      archived: false,
      brand: values.brand ?? null,
      notes: values.notes ?? null,
      created_at: draft.created_at,
      image_urls: draft.image_url ? { photo: draft.image_url } : {},
    }),
  };
}

/** Send a photo to the pipeline; answers the id of the job that processes it. */
export async function uploadPhoto(file: File): Promise<string> {
  try {
    const { job_id } = await apiRequest<{ job_id: string }>('/photo-uploads/', { file });
    return job_id;
  } catch (error) {
    if (error instanceof ApiError && error.status === 413) {
      throw new Error('This photo is larger than 15 MB. Choose a smaller one.', { cause: error });
    }
    if (error instanceof ApiError && error.status === 422) {
      throw new Error('This file is not a photo we can read. Use a JPEG, PNG or WebP photo.', {
        cause: error,
      });
    }
    throw error;
  }
}

export function fetchJob(id: string): Promise<PhotoJob> {
  return apiRequest<PhotoJob>(`/jobs/${id}`);
}

export async function fetchPendingDrafts(): Promise<Draft[]> {
  const { data } = await apiRequest<{ data: ServerDraft[] }>('/drafts/?review_state=pending');
  return data.map(toDraft);
}

export async function updateDraft(item: ClothingItem): Promise<Draft> {
  return toDraft(
    await apiRequest<ServerDraft>(`/drafts/${item.id}`, { method: 'PATCH', json: toServer(item) }),
  );
}

/** Make another image of the piece and choose it. Takes about half a minute. */
export async function makeDraftImage(id: string): Promise<Draft> {
  return toDraft(await apiRequest<ServerDraft>(`/drafts/${id}/images`, { method: 'POST' }));
}

export async function chooseDraftImage(id: string, number: number): Promise<Draft> {
  return toDraft(
    await apiRequest<ServerDraft>(`/drafts/${id}/image`, { method: 'PUT', json: { number } }),
  );
}

/** Add the draft to the closet; answers the new piece. */
export async function approveDraft(id: string): Promise<ClothingItem> {
  return fromServer(await apiRequest<ServerItem>(`/drafts/${id}/approve`, { method: 'POST' }));
}

export async function rejectDraft(id: string): Promise<void> {
  await apiRequest(`/drafts/${id}/reject`, { method: 'POST' });
}
