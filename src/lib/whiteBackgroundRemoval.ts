import { removeImageBackground } from './backgroundRemoval';

const STRICT_BACKGROUND_THRESHOLD = 12;
const MIN_BACKGROUND_RATIO = 0.10;
const MAX_BACKGROUND_RATIO = 0.98;
const MIN_EDGE_CHANNEL = 240;
const MAX_EDGE_DISTANCE_P90 = 10;
const MIN_NEAR_WHITE_EDGE_RATIO = 0.95;
const FEATHER_ALPHA = 208;

export interface RoutedBackgroundRemovalResult {
  dataUrl: string;
  method: 'strict-white' | 'imgly';
}

interface EdgeBackgroundAnalysis {
  color: { r: number; g: number; b: number };
  distanceP90: number;
  nearWhiteRatio: number;
  eligible: boolean;
}

let cachedSource = '';
let cachedWhiteEligibility = false;
let cachedRemoval: Promise<RoutedBackgroundRemovalResult> | null = null;

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 === 0
    ? Math.round((values[middle - 1] + values[middle]) / 2)
    : values[middle];
}

function percentile(values: number[], percentileValue: number): number {
  values.sort((a, b) => a - b);
  return values[Math.min(values.length - 1, Math.floor((values.length - 1) * percentileValue))];
}

function loadImageData(imageSource: string): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context || canvas.width === 0 || canvas.height === 0) {
          reject(new Error('Could not inspect the image background.'));
          return;
        }
        context.drawImage(image, 0, 0);
        resolve(context.getImageData(0, 0, canvas.width, canvas.height));
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Could not inspect the image background.'));
      }
    };
    image.onerror = () => reject(new Error('Could not decode the image background.'));
    image.src = imageSource;
  });
}

function analyzeEdgeBackground(imageData: ImageData): EdgeBackgroundAnalysis {
  const { data, width, height } = imageData;
  const depth = Math.max(1, Math.min(Math.ceil(Math.min(width, height) * 0.01), Math.ceil(Math.min(width, height) / 4)));
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 400));
  const samples: Array<{ r: number; g: number; b: number }> = [];
  const sample = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    if (data[index + 3] < 128) return;
    samples.push({ r: data[index], g: data[index + 1], b: data[index + 2] });
  };

  for (let inset = 0; inset < depth; inset += 1) {
    for (let x = inset; x < width - inset; x += stride) {
      sample(x, inset);
      if (height - 1 - inset !== inset) sample(x, height - 1 - inset);
    }
    for (let y = inset + stride; y < height - inset - stride; y += stride) {
      sample(inset, y);
      if (width - 1 - inset !== inset) sample(width - 1 - inset, y);
    }
  }

  if (samples.length === 0) throw new Error('Could not sample the image edges.');
  const color = {
    r: median(samples.map((pixel) => pixel.r)),
    g: median(samples.map((pixel) => pixel.g)),
    b: median(samples.map((pixel) => pixel.b)),
  };
  const distances = samples.map((pixel) =>
    Math.hypot(pixel.r - color.r, pixel.g - color.g, pixel.b - color.b)
  );
  const nearWhiteRatio = samples.filter(
    (pixel) => pixel.r >= 235 && pixel.g >= 235 && pixel.b >= 235
  ).length / samples.length;
  const distanceP90 = percentile(distances, 0.90);
  const eligible =
    color.r >= MIN_EDGE_CHANNEL &&
    color.g >= MIN_EDGE_CHANNEL &&
    color.b >= MIN_EDGE_CHANNEL &&
    distanceP90 <= MAX_EDGE_DISTANCE_P90 &&
    nearWhiteRatio >= MIN_NEAR_WHITE_EDGE_RATIO;

  return { color, distanceP90, nearWhiteRatio, eligible };
}

function strictWhiteBackgroundRemoval(imageData: ImageData, background: EdgeBackgroundAnalysis['color']): string {
  const { data, width, height } = imageData;
  const pixelCount = width * height;
  const backgroundMask = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let queueStart = 0;
  let queueEnd = 0;

  const enqueue = (pixelIndex: number) => {
    if (backgroundMask[pixelIndex]) return;
    const offset = pixelIndex * 4;
    const distance = Math.hypot(
      data[offset] - background.r,
      data[offset + 1] - background.g,
      data[offset + 2] - background.b
    );
    if (data[offset + 3] !== 0 && distance > STRICT_BACKGROUND_THRESHOLD) return;
    backgroundMask[pixelIndex] = 1;
    queue[queueEnd] = pixelIndex;
    queueEnd += 1;
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  while (queueStart < queueEnd) {
    const pixelIndex = queue[queueStart];
    queueStart += 1;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) enqueue(pixelIndex - 1);
    if (x + 1 < width) enqueue(pixelIndex + 1);
    if (y > 0) enqueue(pixelIndex - width);
    if (y + 1 < height) enqueue(pixelIndex + width);
  }

  const backgroundRatio = queueEnd / pixelCount;
  if (backgroundRatio < MIN_BACKGROUND_RATIO || backgroundRatio > MAX_BACKGROUND_RATIO) {
    throw new Error(`Strict white-background removal produced an implausible background ratio (${backgroundRatio.toFixed(3)}).`);
  }

  const output = new Uint8ClampedArray(data);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const alphaIndex = pixelIndex * 4 + 3;
    output[alphaIndex] = backgroundMask[pixelIndex] ? 0 : data[alphaIndex] === 0 ? 0 : 255;
  }

  // One-pixel inward feather after the binary mask is final; segmentation never uses it.
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelIndex = y * width + x;
      if (backgroundMask[pixelIndex] || data[pixelIndex * 4 + 3] === 0) continue;
      let touchesBackground = false;
      for (let offsetY = -1; offsetY <= 1 && !touchesBackground; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const neighborX = x + offsetX;
          const neighborY = y + offsetY;
          if (neighborX < 0 || neighborX >= width || neighborY < 0 || neighborY >= height) continue;
          if (backgroundMask[neighborY * width + neighborX]) {
            touchesBackground = true;
            break;
          }
        }
      }
      if (touchesBackground) output[pixelIndex * 4 + 3] = FEATHER_ALPHA;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not export the strict white-background result.');
  context.putImageData(new ImageData(output, width, height), 0, 0);
  const dataUrl = canvas.toDataURL('image/png');
  if (!dataUrl.startsWith('data:image/png')) throw new Error('Strict white-background removal returned an invalid image.');
  return dataUrl;
}

async function runRoutedRemoval(imageSource: string, isWhite: boolean): Promise<RoutedBackgroundRemovalResult> {
  if (isWhite) {
    try {
      const imageData = await loadImageData(imageSource);
      const analysis = analyzeEdgeBackground(imageData);
      if (analysis.eligible) {
        return { dataUrl: strictWhiteBackgroundRemoval(imageData, analysis.color), method: 'strict-white' };
      }
    } catch (error) {
      console.warn('Strict white-background removal was not usable; falling back to the standard remover.', error);
    }
  }

  return { dataUrl: await removeImageBackground(imageSource), method: 'imgly' };
}

export function removeImageBackgroundForItem(
  imageSource: string,
  isWhite: boolean
): Promise<RoutedBackgroundRemovalResult> {
  if (cachedRemoval && cachedSource === imageSource && cachedWhiteEligibility === isWhite) return cachedRemoval;
  cachedSource = imageSource;
  cachedWhiteEligibility = isWhite;
  cachedRemoval = runRoutedRemoval(imageSource, isWhite).catch((error) => {
    if (cachedSource === imageSource && cachedWhiteEligibility === isWhite) cachedRemoval = null;
    throw error;
  });
  return cachedRemoval;
}
