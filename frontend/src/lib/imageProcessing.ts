// Image processing utilities for product-style fashion images
// Isolates clothing items from backgrounds and models

export interface ImageEditState {
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  cropX?: number;
  cropY?: number;
  cropWidth?: number;
  cropHeight?: number;
}

export interface ProcessedImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface ImagePreview {
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}

const CATALOG_ASPECT_RATIO = 3 / 4;
const CATALOG_WIDTH = 600;
const CATALOG_HEIGHT = 800;
export const HIGH_QUALITY_CUTOUT_MAX_DIMENSION = 1800;

export type CutoutOpacityStrength = 'stronger' | 'max';

// Strengthens partially transparent foreground pixels while leaving
// near-transparent background pixels and fully opaque pixels untouched.
export function strengthenCutoutOpacity(
  imageSource: string,
  strength: CutoutOpacityStrength = 'stronger',
): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';

    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Could not prepare the cutout enhancement.'));
          return;
        }

        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        context.drawImage(image, 0, 0);

        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        const pixels = imageData.data;
        for (let index = 3; index < pixels.length; index += 4) {
          const alpha = pixels[index];
          if (alpha <= 24 || alpha === 255) continue;

          // Keep the transparent fringe intact, then lift detected foreground alpha.
          const normalizedAlpha = (alpha - 24) / 231;
          const gamma = strength === 'max' ? 0.35 : 0.6;
          pixels[index] = Math.min(255, Math.round(24 + 231 * Math.pow(normalizedAlpha, gamma)));
        }

        context.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Could not strengthen the cutout.'));
      }
    };

    image.onerror = () => reject(new Error('Failed to load the cutout.'));
    image.src = imageSource;
  });
}

export function compressUploadedImage(file: File): Promise<string> {
  const MAX_WIDTH = 1200;
  const MAX_HEIGHT = 1600;
  const JPEG_QUALITY = 0.85;

  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('The selected file is not an image.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);

      try {
        if (!image.naturalWidth || !image.naturalHeight) {
          throw new Error('The selected image has invalid dimensions.');
        }

        const scale = Math.min(1, MAX_WIDTH / image.naturalWidth, MAX_HEIGHT / image.naturalHeight);
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          throw new Error('Could not prepare the image for storage.');
        }

        canvas.width = width;
        canvas.height = height;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);

        resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY));
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Failed to compress the image.'));
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load the selected image.'));
    };

    image.src = objectUrl;
  });
}

export function resizeImageToMaxDimension(
  imageSource: string,
  maxDimension = HIGH_QUALITY_CUTOUT_MAX_DIMENSION,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';

    image.onload = () => {
      try {
        const largestDimension = Math.max(image.naturalWidth, image.naturalHeight);
        if (!largestDimension) throw new Error('The selected image has invalid dimensions.');
        if (largestDimension <= maxDimension) {
          resolve(imageSource);
          return;
        }

        const scale = maxDimension / largestDimension;
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not prepare the high-quality cutout.');

        canvas.width = width;
        canvas.height = height;
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png'));
      } catch (error) {
        reject(
          error instanceof Error
            ? error
            : new Error('Could not resize the high-quality cutout source.'),
        );
      }
    };

    image.onerror = () => reject(new Error('Failed to load the high-quality cutout source.'));
    image.src = imageSource;
  });
}

// Find bounding box of non-transparent content with padding
function findItemBounds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let foundPixels = false;

  // Find bounding box of non-transparent pixels
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];

      if (alpha > 50) {
        foundPixels = true;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }

  if (!foundPixels) {
    // Fallback: use center of image
    return {
      minX: Math.floor(width * 0.2),
      minY: Math.floor(height * 0.1),
      maxX: Math.floor(width * 0.8),
      maxY: Math.floor(height * 0.9),
    };
  }

  // Add padding based on item size
  const itemWidth = maxX - minX;
  const itemHeight = maxY - minY;
  const paddingX = Math.max(5, Math.floor(itemWidth * 0.05));
  const paddingY = Math.max(5, Math.floor(itemHeight * 0.05));

  return {
    minX: Math.max(0, minX - paddingX),
    minY: Math.max(0, minY - paddingY),
    maxX: Math.min(width, maxX + paddingX),
    maxY: Math.min(height, maxY + paddingY),
  };
}

// Create product-style catalog image
export async function processToCatalogImage(
  imageSource: string,
  options: ImageEditState = { zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 },
  outputSize: { width: number; height: number } = { width: CATALOG_WIDTH, height: CATALOG_HEIGHT },
): Promise<ProcessedImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        // Create temporary canvas for processing
        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d');
        if (!tempCtx) {
          reject(new Error('Could not get canvas context'));
          return;
        }

        // Apply crop if specified
        const sourceX = options.cropX || 0;
        const sourceY = options.cropY || 0;
        const sourceWidth = options.cropWidth || img.width;
        const sourceHeight = options.cropHeight || img.height;

        tempCanvas.width = sourceWidth;
        tempCanvas.height = sourceHeight;

        // Draw cropped region
        tempCtx.drawImage(
          img,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          0,
          0,
          sourceWidth,
          sourceHeight,
        );

        // Create final catalog canvas
        const catalogCanvas = document.createElement('canvas');
        const catalogCtx = catalogCanvas.getContext('2d');
        if (!catalogCtx) {
          reject(new Error('Could not get catalog canvas context'));
          return;
        }

        catalogCanvas.width = outputSize.width;
        catalogCanvas.height = outputSize.height;

        // Find clothing item bounds
        const itemBounds = findItemBounds(tempCtx, sourceWidth, sourceHeight);
        const itemWidth = itemBounds.maxX - itemBounds.minX;
        const itemHeight = itemBounds.maxY - itemBounds.minY;

        if (itemWidth <= 0 || itemHeight <= 0) {
          reject(new Error('Could not find clothing item in image'));
          return;
        }

        // Apply user adjustments
        const zoom = options.zoom;
        const offsetX = options.offsetX;
        const offsetY = options.offsetY;
        const rotation = options.rotation;

        // Calculate scale to fit item with padding and zoom
        const padding = 0.1; // 10% padding on each side
        const scale =
          Math.min(
            (outputSize.width * (1 - padding * 2)) / itemWidth,
            (outputSize.height * (1 - padding * 2)) / itemHeight,
          ) * zoom;

        // Center position
        const centerX = outputSize.width / 2 + offsetX;
        const centerY = outputSize.height / 2 + offsetY;

        // Draw the isolated item
        catalogCtx.save();
        catalogCtx.translate(centerX, centerY);
        catalogCtx.rotate((rotation * Math.PI) / 180);

        const drawX = (-itemWidth * scale) / 2;
        const drawY = (-itemHeight * scale) / 2;
        const drawW = itemWidth * scale;
        const drawH = itemHeight * scale;

        catalogCtx.drawImage(
          tempCanvas,
          itemBounds.minX,
          itemBounds.minY,
          itemWidth,
          itemHeight,
          drawX,
          drawY,
          drawW,
          drawH,
        );

        catalogCtx.restore();

        resolve({
          dataUrl: catalogCanvas.toDataURL('image/png'),
          width: outputSize.width,
          height: outputSize.height,
        });
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = imageSource;
  });
}

export async function processToHighQualityCutout(imageSource: string): Promise<ProcessedImage> {
  const source = await loadImage(imageSource);
  const outputHeight = Math.min(
    HIGH_QUALITY_CUTOUT_MAX_DIMENSION,
    Math.max(CATALOG_HEIGHT, source.width, source.height),
  );
  const outputWidth = Math.round(outputHeight * CATALOG_ASPECT_RATIO);
  return processToCatalogImage(
    imageSource,
    { zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 },
    { width: outputWidth, height: outputHeight },
  );
}

// Load image and get dimensions
export async function loadImage(
  source: string,
): Promise<{ width: number; height: number; element: HTMLImageElement }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve({ width: img.width, height: img.height, element: img });
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = source;
  });
}

// Generate preview with crop/zoom/rotate for editing
export async function generateEditPreview(
  imageSource: string,
  displayWidth: number,
  displayHeight: number,
  options: ImageEditState = { zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 },
): Promise<ImagePreview> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not get canvas context'));
          return;
        }

        canvas.width = displayWidth;
        canvas.height = displayHeight;

        // Fill with white background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, displayWidth, displayHeight);

        // Calculate source region (crop)
        let sourceX = options.cropX || 0;
        let sourceY = options.cropY || 0;
        let sourceWidth = options.cropWidth || img.width;
        let sourceHeight = options.cropHeight || img.height;

        // Clamp crop to image bounds
        sourceX = Math.max(0, Math.min(sourceX, img.width - sourceWidth));
        sourceY = Math.max(0, Math.min(sourceY, img.height - sourceHeight));
        sourceWidth = Math.min(sourceWidth, img.width - sourceX);
        sourceHeight = Math.min(sourceHeight, img.height - sourceY);

        // Calculate zoom and offset
        const zoom = options.zoom || 1;
        const offsetX = options.offsetX || 0;
        const offsetY = options.offsetY || 0;
        const rotation = options.rotation || 0;

        // Calculate scale to fit container
        const maxScale = Math.min(displayWidth / sourceWidth, displayHeight / sourceHeight);

        const scale = maxScale * zoom;
        const scaledWidth = sourceWidth * scale;
        const scaledHeight = sourceHeight * scale;

        // Center with offsets
        const centerX = (displayWidth - scaledWidth) / 2 + offsetX;
        const centerY = (displayHeight - scaledHeight) / 2 + offsetY;

        // Draw with rotation
        ctx.save();
        ctx.translate(displayWidth / 2, displayHeight / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.translate(-displayWidth / 2, -displayHeight / 2);

        ctx.drawImage(
          img,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          centerX,
          centerY,
          scaledWidth,
          scaledHeight,
        );

        ctx.restore();

        resolve({
          dataUrl: canvas.toDataURL('image/jpeg', 0.93),
          naturalWidth: img.width,
          naturalHeight: img.height,
        });
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = imageSource;
  });
}
