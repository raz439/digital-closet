// Follows the photos being processed and the drafts waiting for review. It lives
// in App, so processing goes on when the review window is closed.

import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api';
import {
  approveDraft,
  chooseDraftImage,
  type Draft,
  fetchJob,
  fetchPendingDrafts,
  makeDraftImage,
  rejectDraft,
  updateDraft,
  uploadPhoto,
} from './draftsApi';
import type { ClothingItem } from './wardrobe';

const POLL_MS = 2000;
// Remembers unfinished photos, so reloading the page does not lose them.
const STORAGE_KEY = 'armoire_photo_jobs';

export interface PhotoInProgress {
  /** Made in the browser, because the job has no id until the upload ends. */
  key: string;
  name: string;
  jobId?: string;
  /** Why this photo gave no drafts; unset while it is being processed. */
  problem?: string;
}

/** Another image of a draft: being made, or the reason why it could not be. */
export interface ImageInProgress {
  problem?: string;
}

function loadPhotos(): PhotoInProgress[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? (saved as PhotoInProgress[]) : [];
  } catch {
    return [];
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function usePhotoDrafts(onApproved: (item: ClothingItem) => void) {
  const [photos, setPhotos] = useState<PhotoInProgress[]>(loadPhotos);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [newImages, setNewImages] = useState<Record<string, ImageInProgress | undefined>>({});
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setDrafts(await fetchPendingDrafts());
      setError('');
    } catch (loadError) {
      setError(`Could not load the pieces to review: ${message(loadError)}`);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const unfinished = photos.filter((photo) => photo.jobId && !photo.problem);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(unfinished));
  }, [photos]);

  const waitingJobs = photos
    .filter((photo) => photo.jobId && !photo.problem)
    .map((photo) => photo.jobId)
    .join(',');

  useEffect(() => {
    if (!waitingJobs) return;
    let active = true;
    let timer: number;

    const finish = (jobId: string, problem?: string) =>
      setPhotos((current) =>
        problem
          ? current.map((photo) => (photo.jobId === jobId ? { ...photo, problem } : photo))
          : current.filter((photo) => photo.jobId !== jobId),
      );

    const check = async (jobId: string) => {
      try {
        const job = await fetchJob(jobId);
        if (!active) return;
        if (job.status === 'failed') {
          finish(jobId, job.error ?? 'We could not process this photo. Try uploading it again.');
        } else if (job.status === 'ready_for_review') {
          if (job.draft_ids.length > 0) await refresh();
          finish(jobId, job.draft_ids.length > 0 ? undefined : 'No clothes found in this photo.');
        }
      } catch (checkError) {
        // Another user's job, after logging in to a different account. Any other
        // failure, such as a lost connection, is tried again.
        if (active && checkError instanceof ApiError && checkError.status === 404) finish(jobId);
      }
    };

    const poll = async () => {
      await Promise.all(waitingJobs.split(',').map(check));
      if (active) timer = window.setTimeout(() => void poll(), POLL_MS);
    };
    timer = window.setTimeout(() => void poll(), POLL_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [waitingJobs, refresh]);

  /** Returns whether the photo was accepted; if not, `problem` says why. */
  const upload = async (file: File): Promise<boolean> => {
    const key = crypto.randomUUID();
    setPhotos((current) => [...current, { key, name: file.name }]);
    let result: Partial<PhotoInProgress>;
    try {
      result = { jobId: await uploadPhoto(file) };
    } catch (uploadError) {
      result = { problem: message(uploadError) };
    }
    setPhotos((current) =>
      current.map((photo) => (photo.key === key ? { ...photo, ...result } : photo)),
    );
    return !result.problem;
  };

  const removeDraft = (id: string) =>
    setDrafts((current) => current.filter((draft) => draft.id !== id));

  const replaceDraft = (changed: Draft) =>
    setDrafts((current) => current.map((draft) => (draft.id === changed.id ? changed : draft)));

  const review = async (action: () => Promise<void>) => {
    setError('');
    try {
      await action();
    } catch (reviewError) {
      // Already reviewed in another tab, for example: show what is still waiting.
      if (reviewError instanceof ApiError && reviewError.status === 409) await refresh();
      setError(message(reviewError));
    }
  };

  return {
    photos,
    drafts,
    /** By the draft's id. It lives here, so closing the window does not stop it. */
    newImages,
    error,
    refresh,
    upload,
    dismissPhoto: (key: string) =>
      setPhotos((current) => current.filter((photo) => photo.key !== key)),
    /** Add these drafts to the closet, stopping at the first that fails. */
    approve: (ids: string[]) =>
      review(async () => {
        for (const id of ids) {
          onApproved(await approveDraft(id));
          removeDraft(id);
        }
      }),
    reject: (id: string) =>
      review(async () => {
        await rejectDraft(id);
        removeDraft(id);
      }),
    saveEdits: async (item: ClothingItem) => replaceDraft(await updateDraft(item)),
    makeImage: async (id: string) => {
      setNewImages((current) => ({ ...current, [id]: {} }));
      let result: ImageInProgress | undefined;
      try {
        replaceDraft(await makeDraftImage(id));
      } catch (makeError) {
        result = { problem: message(makeError) };
        // The image may still have been made, such as when only the connection was lost.
        await refresh();
      }
      setNewImages((current) => ({ ...current, [id]: result }));
    },
    chooseImage: (id: string, number: number) =>
      review(async () => replaceDraft(await chooseDraftImage(id, number))),
  };
}

export type PhotoDrafts = ReturnType<typeof usePhotoDrafts>;
