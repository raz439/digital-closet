import { fetchItems } from './closetApi';
import { resolveImageDataForSnapshot } from './imageStorage';

export interface WardrobeBackup {
  file: Blob;
  /** Names of the pieces whose image could not be read; they are saved without it. */
  missingImages: string[];
}

/**
 * The closet as a backup file, with each piece's image inside it. The backend
 * answers only short-lived links to the images, so a saved link would stop
 * working; the closet is fetched again first, so that the links are fresh.
 */
export async function createWardrobeBackup(): Promise<WardrobeBackup> {
  const missingImages: string[] = [];
  const pieces = await Promise.all(
    (await fetchItems()).map(async ({ preview_url: _preview, ...item }) => {
      if (!item.image_url) return item;
      try {
        return { ...item, image_url: await resolveImageDataForSnapshot(item.image_url) };
      } catch (error) {
        console.error(`Error exporting the image of ${item.name}:`, error);
        missingImages.push(item.name);
        return { ...item, image_url: '', has_image: false };
      }
    }),
  );

  // One part per piece: a big closet's images may not fit in a single string.
  const parts = pieces.map((piece, index) => `${index > 0 ? ',\n' : ''}${JSON.stringify(piece)}`);
  const file = new Blob(
    [`{"version":2,"exportedAt":"${new Date().toISOString()}","items":[\n`, ...parts, '\n]}\n'],
    { type: 'application/json' },
  );
  return { file, missingImages };
}
