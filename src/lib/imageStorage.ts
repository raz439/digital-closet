import { createElement, ImgHTMLAttributes, ReactNode, useEffect, useState } from 'react';
import type { ClothingItem } from './supabase';

const DATABASE_NAME = 'digital-closet';
const DATABASE_VERSION = 1;
const IMAGE_STORE = 'wardrobe-images';
const REFERENCE_PREFIX = 'indexeddb:';
const LOOK_SNAPSHOT_PREFIX = 'look-snapshot:';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(IMAGE_STORE)) {
        database.createObjectStore(IMAGE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open image storage.'));
    request.onblocked = () => reject(new Error('Image storage is blocked by another tab.'));
  });
}

function runRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(IMAGE_STORE, mode);
        const request = action(transaction.objectStore(IMAGE_STORE));
        let result: T;

        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () => reject(request.error ?? new Error('Image storage operation failed.'));
        transaction.oncomplete = () => {
          database.close();
          resolve(result);
        };
        transaction.onerror = () => {
          database.close();
          reject(transaction.error ?? new Error('Image storage transaction failed.'));
        };
        transaction.onabort = () => {
          database.close();
          reject(transaction.error ?? new Error('Image storage transaction was cancelled.'));
        };
      })
  );
}

export function saveImage(imageId: string, dataUrl: string): Promise<void> {
  return runRequest('readwrite', (store) => store.put(dataUrl, imageId)).then(() => undefined);
}

export function saveImages(images: Record<string, string>): Promise<void> {
  const entries = Object.entries(images);
  if (entries.length === 0) return Promise.resolve();

  return openDatabase().then(
    (database) =>
      new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(IMAGE_STORE, 'readwrite');
        const store = transaction.objectStore(IMAGE_STORE);
        entries.forEach(([imageId, dataUrl]) => store.put(dataUrl, imageId));
        transaction.oncomplete = () => {
          database.close();
          resolve();
        };
        transaction.onerror = () => {
          database.close();
          reject(transaction.error ?? new Error('Could not restore wardrobe images.'));
        };
        transaction.onabort = () => {
          database.close();
          reject(transaction.error ?? new Error('Image restore was cancelled.'));
        };
      })
  );
}

export function getImage(imageId: string): Promise<string | null> {
  return runRequest<string | undefined>('readonly', (store) => store.get(imageId)).then((value) => value ?? null);
}

export function deleteImage(imageId: string): Promise<void> {
  return runRequest('readwrite', (store) => store.delete(imageId)).then(() => undefined);
}

export function createImageReference(imageId: string): string {
  return `${REFERENCE_PREFIX}${imageId}`;
}

export function getLookSnapshotImageId(clothingItemId: string): string {
  return `${LOOK_SNAPSHOT_PREFIX}${clothingItemId}`;
}

export function createLookSnapshotReference(clothingItemId: string): string {
  return createImageReference(getLookSnapshotImageId(clothingItemId));
}

export async function resolveImageDataForSnapshot(storedUrl: string): Promise<string> {
  const imageId = getImageId(storedUrl);
  if (imageId) {
    const storedImage = await getImage(imageId);
    if (!storedImage) throw new Error('The wardrobe image is missing from local image storage.');
    return storedImage;
  }

  if (storedUrl.startsWith('data:image/')) return storedUrl;
  if (!storedUrl) throw new Error('The wardrobe item has no image to preserve.');

  const response = await fetch(storedUrl);
  if (!response.ok) throw new Error(`Could not load the wardrobe image (${response.status}).`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('The wardrobe image source did not return an image.');

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read the wardrobe image.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the wardrobe image.'));
    reader.readAsDataURL(blob);
  });
}

export function hasMigratableLegacyImages(items: ClothingItem[]): boolean {
  return items.some((item) => item.has_image !== false && item.image_url.startsWith('data:image/'));
}

export async function migrateLegacyBase64Images(
  items: ClothingItem[]
): Promise<{ items: ClothingItem[]; migratedCount: number; failedCount: number }> {
  let migratedCount = 0;
  let failedCount = 0;

  const migratedItems = await Promise.all(
    items.map(async (item) => {
      if (item.has_image === false || !item.image_url.startsWith('data:image/')) return item;

      const imageId = `legacy-${item.id}`;
      try {
        await saveImage(imageId, item.image_url);
        migratedCount += 1;
        return { ...item, image_url: createImageReference(imageId) };
      } catch (error) {
        failedCount += 1;
        console.error(`Error migrating legacy image for item ${item.id}:`, error);
        return item;
      }
    })
  );

  return { items: migratedItems, migratedCount, failedCount };
}

export function getImageId(reference: string): string | null {
  return reference.startsWith(REFERENCE_PREFIX) ? reference.slice(REFERENCE_PREFIX.length) || null : null;
}

export function useResolvedImageUrl(storedUrl: string): string {
  const [resolvedUrl, setResolvedUrl] = useState(() => (getImageId(storedUrl) ? '' : storedUrl));

  useEffect(() => {
    const imageId = getImageId(storedUrl);
    if (!imageId) {
      setResolvedUrl(storedUrl);
      return;
    }

    let active = true;
    setResolvedUrl('');
    getImage(imageId)
      .then((image) => {
        if (active) setResolvedUrl(image ?? '');
      })
      .catch((error) => {
        console.error('Error loading wardrobe image:', error);
        if (active) setResolvedUrl('');
      });

    return () => {
      active = false;
    };
  }, [storedUrl]);

  return resolvedUrl;
}

interface StoredImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  storedUrl: string;
  fallback?: ReactNode;
}

export function StoredImage({ storedUrl, fallback = null, ...props }: StoredImageProps) {
  const resolvedUrl = useResolvedImageUrl(storedUrl);
  return resolvedUrl ? createElement('img', { ...props, src: resolvedUrl }) : fallback;
}
