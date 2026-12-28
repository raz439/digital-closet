import {
  createElement,
  ImgHTMLAttributes,
  ReactNode,
  SyntheticEvent,
  useEffect,
  useState,
} from 'react';
import type { ClothingItem } from './wardrobe';

const DATABASE_NAME = 'digital-closet';
const DATABASE_VERSION = 1;
const IMAGE_STORE = 'wardrobe-images';
const REFERENCE_PREFIX = 'indexeddb:';

export interface VisibleImageBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  sourceWidth?: number;
  sourceHeight?: number;
  /** The garment's width at every row from its top to its bottom, as parts of the photo's
   * width: from edge to edge, and only the part at the center, between the sleeves. The
   * center is 0 where nothing is there, such as an open front or below the hem. */
  rowWidths?: { full: number; center: number }[];
}

export const FULL_IMAGE_BOUNDS: VisibleImageBounds = { x: 0, y: 0, width: 1, height: 1 };
const visibleBoundsCache = new Map<string, Promise<VisibleImageBounds>>();
// Large enough to skip soft shadows around a garment without a background.
const ALPHA_THRESHOLD = 64;
// How far a pixel's color must be from a plain light background to be the garment.
const BACKGROUND_DISTANCE = 18;
const LIGHTEST_BACKGROUND = 215;
const MEASURE_SIDE = 400;
// Light spots in a pattern can look like background. Gaps this narrow are the garment.
const GARMENT_GAP = 0.03;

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

function runRequest<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(IMAGE_STORE, mode);
        const request = action(transaction.objectStore(IMAGE_STORE));
        let result: T;

        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () =>
          reject(request.error ?? new Error('Image storage operation failed.'));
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
      }),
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
      }),
  );
}

export function getImage(imageId: string): Promise<string | null> {
  return runRequest<string | undefined>('readonly', (store) => store.get(imageId)).then(
    (value) => value ?? null,
  );
}

export function deleteImage(imageId: string): Promise<void> {
  return runRequest('readwrite', (store) => store.delete(imageId)).then(() => undefined);
}

function getItemImageReferences(item: ClothingItem): string[] {
  return [item.image_url, item.original_image_url ?? '', item.high_quality_cutout_url ?? ''];
}

export function getReferencedImageIds(
  items: ClothingItem[],
  additionalReferences: string[] = [],
): Set<string> {
  return new Set(
    [...items.flatMap(getItemImageReferences), ...additionalReferences]
      .map((reference) => getImageId(reference))
      .filter((imageId): imageId is string => Boolean(imageId)),
  );
}

/**
 * Removes stored images that are no longer referenced by wardrobe metadata.
 * Callers may provide other references to keep, such as the pictures of looks
 * saved by the older, browser-only version of the app.
 */
export async function cleanupOrphanedImages(
  items: ClothingItem[],
  additionalReferences: string[] = [],
): Promise<{ deletedCount: number; keptCount: number }> {
  const referencedImageIds = getReferencedImageIds(items, additionalReferences);

  return openDatabase().then(
    (database) =>
      new Promise<{ deletedCount: number; keptCount: number }>((resolve, reject) => {
        const transaction = database.transaction(IMAGE_STORE, 'readwrite');
        const store = transaction.objectStore(IMAGE_STORE);
        const keysRequest = store.getAllKeys();
        let deletedCount = 0;
        let keptCount = 0;

        keysRequest.onsuccess = () => {
          for (const key of keysRequest.result) {
            if (typeof key === 'string' && referencedImageIds.has(key)) {
              keptCount += 1;
              continue;
            }
            store.delete(key);
            deletedCount += 1;
          }
        };
        keysRequest.onerror = () => {
          transaction.abort();
        };
        transaction.oncomplete = () => {
          database.close();
          resolve({ deletedCount, keptCount });
        };
        transaction.onerror = () => {
          database.close();
          reject(transaction.error ?? new Error('Could not clean up orphaned wardrobe images.'));
        };
        transaction.onabort = () => {
          database.close();
          reject(
            transaction.error ??
              keysRequest.error ??
              new Error('Wardrobe image cleanup was cancelled.'),
          );
        };
      }),
  );
}

export function createImageReference(imageId: string): string {
  return `${REFERENCE_PREFIX}${imageId}`;
}

export async function resolveImageDataForSnapshot(
  storedUrl: string,
  fallbackStoredUrl = '',
): Promise<string> {
  try {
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
    if (!blob.type.startsWith('image/'))
      throw new Error('The wardrobe image source did not return an image.');

    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Could not read the wardrobe image.'));
      };
      reader.onerror = () =>
        reject(reader.error ?? new Error('Could not read the wardrobe image.'));
      reader.readAsDataURL(blob);
    });
  } catch (error) {
    if (fallbackStoredUrl && fallbackStoredUrl !== storedUrl) {
      return resolveImageDataForSnapshot(fallbackStoredUrl);
    }
    throw error;
  }
}

/**
 * Where the garment is inside its photo: the part that is not transparent, or not the
 * plain light background. Null when the background is neither, such as a room.
 */
export function measureGarment(image: HTMLImageElement): VisibleImageBounds | null {
  const { naturalWidth, naturalHeight } = image;
  const shrink = Math.min(1, MEASURE_SIDE / Math.max(naturalWidth, naturalHeight));
  const width = Math.round(naturalWidth * shrink);
  const height = Math.round(naturalHeight * shrink);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || width === 0 || height === 0) return null;
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;

  const border: number[] = [];
  for (let x = 0; x < width; x += 1) border.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y += 1) border.push(y * width, y * width + width - 1);
  const median = (channel: number) =>
    border.map((pixel) => pixels[pixel * 4 + channel]).sort((a, b) => a - b)[border.length >> 1];
  const background = [median(0), median(1), median(2)];
  const isTransparent = median(3) <= ALPHA_THRESHOLD;
  const isGarment = (pixel: number) =>
    isTransparent
      ? pixels[pixel * 4 + 3] > ALPHA_THRESHOLD
      : background.some(
          (value, channel) => Math.abs(pixels[pixel * 4 + channel] - value) > BACKGROUND_DISTANCE,
        );
  if (!isTransparent) {
    const plain = border.filter((pixel) => !isGarment(pixel)).length / border.length;
    if (Math.min(...background) < LIGHTEST_BACKGROUND || plain < 0.8) return null;
  }

  const rows = new Array<number>(height).fill(0);
  const columns = new Array<number>(width).fill(0);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isGarment(y * width + x)) continue;
      rows[y] += 1;
      columns[x] += 1;
    }
  }
  // A single pixel in a row or a column is noise.
  const extent = (counts: number[]) => {
    const start = counts.findIndex((count) => count > 1);
    const end = counts.length - [...counts].reverse().findIndex((count) => count > 1);
    return { start, size: end - start };
  };
  const vertical = extent(rows);
  const horizontal = extent(columns);
  if (vertical.start < 0 || horizontal.start < 0) return null;

  const center = horizontal.start + horizontal.size / 2;
  const rowWidths = Array.from({ length: vertical.size }, (_, index) => {
    const row = (vertical.start + index) * width;
    const parts: { start: number; end: number }[] = [];
    for (let x = horizontal.start; x < horizontal.start + horizontal.size; x += 1) {
      if (!isGarment(row + x)) continue;
      const last = parts[parts.length - 1];
      if (last && x - last.end <= GARMENT_GAP * width) last.end = x + 1;
      else parts.push({ start: x, end: x + 1 });
    }
    if (parts.length === 0) return { full: 0, center: 0 };
    const full = { start: parts[0].start, end: parts[parts.length - 1].end };
    const body = parts.find((part) => part.start <= center && part.end >= center);
    return {
      full: (full.end - full.start) / width,
      center: body ? (body.end - body.start) / width : 0,
    };
  });
  return {
    x: horizontal.start / width,
    y: vertical.start / height,
    width: horizontal.size / width,
    height: vertical.size / height,
    sourceWidth: naturalWidth,
    sourceHeight: naturalHeight,
    rowWidths,
  };
}

export function getVisibleImageBounds(
  storedUrl: string,
  fallbackStoredUrl = '',
): Promise<VisibleImageBounds> {
  const cacheKey = `${storedUrl}\u0000${fallbackStoredUrl}`;
  const cached = visibleBoundsCache.get(cacheKey);
  if (cached) return cached;

  const calculation = resolveImageDataForSnapshot(storedUrl, fallbackStoredUrl)
    .then(async (resolvedUrl) => {
      const image = new Image();
      image.src = resolvedUrl;
      await image.decode();
      return (
        measureGarment(image) ?? {
          ...FULL_IMAGE_BOUNDS,
          sourceWidth: image.naturalWidth,
          sourceHeight: image.naturalHeight,
        }
      );
    })
    .catch((error) => {
      console.warn('Could not calculate visible image bounds; using the full image bounds.', error);
      return FULL_IMAGE_BOUNDS;
    });
  visibleBoundsCache.set(cacheKey, calculation);
  return calculation;
}

// Old or hand-edited items may have no image_url at all.
function isBase64Image(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith('data:image/');
}

export function hasMigratableLegacyImages(items: ClothingItem[]): boolean {
  return items.some((item) => item.has_image !== false && isBase64Image(item.image_url));
}

export async function migrateLegacyBase64Images(
  items: ClothingItem[],
): Promise<{ items: ClothingItem[]; migratedCount: number; failedCount: number }> {
  let migratedCount = 0;
  let failedCount = 0;

  const migratedItems = await Promise.all(
    items.map(async (item) => {
      if (item.has_image === false || !isBase64Image(item.image_url)) return item;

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
    }),
  );

  return { items: migratedItems, migratedCount, failedCount };
}

export function getImageId(reference: string): string | null {
  return reference.startsWith(REFERENCE_PREFIX)
    ? reference.slice(REFERENCE_PREFIX.length) || null
    : null;
}

export function useResolvedImageUrl(storedUrl: string, fallbackStoredUrl = ''): string {
  const [resolvedUrl, setResolvedUrl] = useState(() => (getImageId(storedUrl) ? '' : storedUrl));

  useEffect(() => {
    let active = true;
    const resolveStoredUrl = async (reference: string): Promise<string> => {
      const imageId = getImageId(reference);
      if (!imageId) return reference;
      return (await getImage(imageId)) ?? '';
    };

    if (getImageId(storedUrl)) setResolvedUrl('');
    resolveStoredUrl(storedUrl)
      .then(
        async (image) => image || (fallbackStoredUrl ? resolveStoredUrl(fallbackStoredUrl) : ''),
      )
      .then((image) => {
        if (active) setResolvedUrl(image);
      })
      .catch((error) => {
        console.error('Error loading wardrobe image:', error);
        if (!active) return;
        if (!fallbackStoredUrl) {
          setResolvedUrl('');
          return;
        }
        resolveStoredUrl(fallbackStoredUrl)
          .then((image) => {
            if (active) setResolvedUrl(image);
          })
          .catch((fallbackError) => {
            console.error('Error loading fallback wardrobe image:', fallbackError);
            if (active) setResolvedUrl('');
          });
      });

    return () => {
      active = false;
    };
  }, [storedUrl, fallbackStoredUrl]);

  return resolvedUrl;
}

interface StoredImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  storedUrl: string;
  fallbackStoredUrl?: string;
  fallback?: ReactNode;
}

export function StoredImage({
  storedUrl,
  fallbackStoredUrl = '',
  fallback = null,
  ...props
}: StoredImageProps) {
  const resolvedUrl = useResolvedImageUrl(storedUrl, fallbackStoredUrl);
  const resolvedFallbackUrl = useResolvedImageUrl(fallbackStoredUrl);
  const [failedUrl, setFailedUrl] = useState('');
  const displayedUrl = resolvedUrl && resolvedUrl !== failedUrl ? resolvedUrl : resolvedFallbackUrl;
  const { onError, ...imageProps } = props;

  useEffect(() => setFailedUrl(''), [storedUrl, fallbackStoredUrl]);

  return displayedUrl
    ? createElement('img', {
        ...imageProps,
        src: displayedUrl,
        onError: (event: SyntheticEvent<HTMLImageElement>) => {
          if (displayedUrl !== resolvedFallbackUrl) setFailedUrl(displayedUrl);
          onError?.(event);
        },
      })
    : fallback;
}
