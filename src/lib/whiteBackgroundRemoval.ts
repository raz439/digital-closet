import { removeImageBackground } from './backgroundRemoval';

const STRICT_BACKGROUND_THRESHOLD = 12;
const SOFT_SHADOW_BACKGROUND_THRESHOLD = 48;
const SOFT_SHADOW_MIN_LUMINANCE = 225;
const SOFT_SHADOW_MAX_CHROMA = 10;
const EXTERIOR_SHADOW_BACKGROUND_THRESHOLD = 70;
const EXTERIOR_SHADOW_MIN_LUMINANCE = 215;
const EXTERIOR_SHADOW_MAX_CHROMA = 10;
const EXTERIOR_SHADOW_MAX_LOCAL_GRADIENT = 24;
const EXTERIOR_SHADOW_BAND_RATIO = 0.006;
const EXTERIOR_SHADOW_MAX_BAND_DEPTH = 12;
const EXTERIOR_SHADOW_MAX_IMAGE_RATIO = 0.01;
const EXTERIOR_SHADOW_MAX_FOREGROUND_RATIO = 0.15;
const HYBRID_BOUNDARY_BAND_RATIO = 0.006;
const HYBRID_BOUNDARY_MIN_DEPTH = 4;
const HYBRID_BOUNDARY_MAX_DEPTH = 12;
const HYBRID_FOREGROUND_ALPHA = 192;
const HYBRID_THIN_DETAIL_ALPHA = 240;
const SPUR_MIN_LUMINANCE = 180;
const SPUR_MAX_CHROMA = 25;
const SPUR_MAX_LOCAL_GRADIENT = 24;
const SPUR_MAX_COMPONENT_FOREGROUND_RATIO = 0.0003;
const SPUR_MAX_TOTAL_FOREGROUND_RATIO = 0.0005;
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

export type BackgroundRemovalMode = 'standard' | 'preserve_texture';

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

async function strictWhiteBackgroundRemoval(
  imageData: ImageData,
  background: EdgeBackgroundAnalysis['color'],
  imageSource: string
): Promise<string> {
  const { data, width, height } = imageData;
  const pixelCount = width * height;
  const backgroundMask = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let queueStart = 0;
  let queueEnd = 0;

  const enqueue = (pixelIndex: number, allowSoftShadow: boolean) => {
    if (backgroundMask[pixelIndex]) return;
    const offset = pixelIndex * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const distance = Math.hypot(
      red - background.r,
      green - background.g,
      blue - background.b
    );
    if (data[offset + 3] !== 0 && distance > STRICT_BACKGROUND_THRESHOLD) {
      const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
      const isSoftShadow =
        allowSoftShadow &&
        distance <= SOFT_SHADOW_BACKGROUND_THRESHOLD &&
        luminance >= SOFT_SHADOW_MIN_LUMINANCE &&
        chroma <= SOFT_SHADOW_MAX_CHROMA;
      if (!isSoftShadow) return;
    }
    backgroundMask[pixelIndex] = 1;
    queue[queueEnd] = pixelIndex;
    queueEnd += 1;
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x, false);
    enqueue((height - 1) * width + x, false);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(y * width, false);
    enqueue(y * width + width - 1, false);
  }
  while (queueStart < queueEnd) {
    const pixelIndex = queue[queueStart];
    queueStart += 1;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) enqueue(pixelIndex - 1, true);
    if (x + 1 < width) enqueue(pixelIndex + 1, true);
    if (y > 0) enqueue(pixelIndex - width, true);
    if (y + 1 < height) enqueue(pixelIndex + width, true);
  }

  const backgroundRatio = queueEnd / pixelCount;
  if (backgroundRatio < MIN_BACKGROUND_RATIO || backgroundRatio > MAX_BACKGROUND_RATIO) {
    throw new Error(`Strict white-background removal produced an implausible background ratio (${backgroundRatio.toFixed(3)}).`);
  }

  const baseForegroundCount = pixelCount - queueEnd;
  const maxBandDepth = Math.max(
    2,
    Math.min(EXTERIOR_SHADOW_MAX_BAND_DEPTH, Math.round(Math.min(width, height) * EXTERIOR_SHADOW_BAND_RATIO))
  );
  const maxAdditionalBackground = Math.max(1, Math.floor(Math.min(
    pixelCount * EXTERIOR_SHADOW_MAX_IMAGE_RATIO,
    baseForegroundCount * EXTERIOR_SHADOW_MAX_FOREGROUND_RATIO
  )));
  const expandedBackgroundMask = new Uint8Array(backgroundMask);
  const shadowQueue = new Int32Array(pixelCount);
  const shadowDepth = new Uint8Array(pixelCount);
  let shadowQueueStart = 0;
  let shadowQueueEnd = 0;
  let additionalBackgroundCount = 0;
  let unsafeShadowExpansion = false;

  const enqueueExteriorShadow = (pixelIndex: number, fromPixelIndex: number, depth: number): boolean => {
    if (depth > maxBandDepth || expandedBackgroundMask[pixelIndex]) return false;
    const offset = pixelIndex * 4;
    const fromOffset = fromPixelIndex * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const distance = Math.hypot(
      red - background.r,
      green - background.g,
      blue - background.b
    );
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    const localGradient = Math.hypot(
      red - data[fromOffset],
      green - data[fromOffset + 1],
      blue - data[fromOffset + 2]
    );
    if (
      distance > EXTERIOR_SHADOW_BACKGROUND_THRESHOLD ||
      luminance < EXTERIOR_SHADOW_MIN_LUMINANCE ||
      chroma > EXTERIOR_SHADOW_MAX_CHROMA ||
      localGradient > EXTERIOR_SHADOW_MAX_LOCAL_GRADIENT
    ) return false;

    expandedBackgroundMask[pixelIndex] = 1;
    shadowQueue[shadowQueueEnd] = pixelIndex;
    shadowDepth[shadowQueueEnd] = depth;
    shadowQueueEnd += 1;
    additionalBackgroundCount += 1;
    if (additionalBackgroundCount > maxAdditionalBackground) unsafeShadowExpansion = true;
    return true;
  };

  // Seed the cleanup only from foreground pixels directly beside the established
  // background. Subsequent expansion is capped to the narrow band above.
  for (let y = 0; y < height && !unsafeShadowExpansion; y += 1) {
    for (let x = 0; x < width && !unsafeShadowExpansion; x += 1) {
      const pixelIndex = y * width + x;
      if (backgroundMask[pixelIndex]) continue;
      const backgroundNeighbors = [
        x > 0 ? pixelIndex - 1 : -1,
        x + 1 < width ? pixelIndex + 1 : -1,
        y > 0 ? pixelIndex - width : -1,
        y + 1 < height ? pixelIndex + width : -1,
      ];
      for (const neighborIndex of backgroundNeighbors) {
        if (neighborIndex >= 0 && backgroundMask[neighborIndex] &&
            enqueueExteriorShadow(pixelIndex, neighborIndex, 1)) break;
      }
    }
  }

  while (shadowQueueStart < shadowQueueEnd && !unsafeShadowExpansion) {
    const pixelIndex = shadowQueue[shadowQueueStart];
    const depth = shadowDepth[shadowQueueStart];
    shadowQueueStart += 1;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) enqueueExteriorShadow(pixelIndex - 1, pixelIndex, depth + 1);
    if (x + 1 < width) enqueueExteriorShadow(pixelIndex + 1, pixelIndex, depth + 1);
    if (y > 0) enqueueExteriorShadow(pixelIndex - width, pixelIndex, depth + 1);
    if (y + 1 < height) enqueueExteriorShadow(pixelIndex + width, pixelIndex, depth + 1);
  }

  const strictBackgroundMask = unsafeShadowExpansion ? backgroundMask : expandedBackgroundMask;
  let finalBackgroundMask = strictBackgroundMask;

  try {
    const imglyImageData = await loadImageData(await removeImageBackground(imageSource));
    if (imglyImageData.width !== width || imglyImageData.height !== height) {
      throw new Error('Hybrid background-removal masks have incompatible dimensions.');
    }

    const boundaryDepth = Math.max(
      HYBRID_BOUNDARY_MIN_DEPTH,
      Math.min(HYBRID_BOUNDARY_MAX_DEPTH, Math.round(Math.min(width, height) * HYBRID_BOUNDARY_BAND_RATIO))
    );
    const depthFromBackground = new Uint8Array(pixelCount);
    depthFromBackground.fill(255);
    const depthQueue = new Int32Array(pixelCount);
    let depthQueueStart = 0;
    let depthQueueEnd = 0;

    for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
      if (!strictBackgroundMask[pixelIndex]) continue;
      depthFromBackground[pixelIndex] = 0;
      depthQueue[depthQueueEnd] = pixelIndex;
      depthQueueEnd += 1;
    }

    while (depthQueueStart < depthQueueEnd) {
      const pixelIndex = depthQueue[depthQueueStart];
      depthQueueStart += 1;
      const depth = depthFromBackground[pixelIndex];
      if (depth >= boundaryDepth) continue;
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      const nextDepth = depth + 1;
      const visit = (neighborIndex: number) => {
        if (strictBackgroundMask[neighborIndex] || depthFromBackground[neighborIndex] !== 255) return;
        depthFromBackground[neighborIndex] = nextDepth;
        depthQueue[depthQueueEnd] = neighborIndex;
        depthQueueEnd += 1;
      };
      if (x > 0) visit(pixelIndex - 1);
      if (x + 1 < width) visit(pixelIndex + 1);
      if (y > 0) visit(pixelIndex - width);
      if (y + 1 < height) visit(pixelIndex + width);
    }

    const retainedForeground = new Uint8Array(pixelCount);
    const reconstructionQueue = new Int32Array(pixelCount);
    let reconstructionQueueStart = 0;
    let reconstructionQueueEnd = 0;
    for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
      if (!strictBackgroundMask[pixelIndex] && depthFromBackground[pixelIndex] === 255) {
        retainedForeground[pixelIndex] = 1;
        reconstructionQueue[reconstructionQueueEnd] = pixelIndex;
        reconstructionQueueEnd += 1;
      }
    }

    const imglyPixels = imglyImageData.data;
    const reconstructBoundary = (minimumAlpha: number, requireOutwardProgress: boolean) => {
      reconstructionQueueStart = 0;
      while (reconstructionQueueStart < reconstructionQueueEnd) {
        const pixelIndex = reconstructionQueue[reconstructionQueueStart];
        reconstructionQueueStart += 1;
        const x = pixelIndex % width;
        const y = Math.floor(pixelIndex / width);
        const currentDepth = depthFromBackground[pixelIndex] === 255
          ? boundaryDepth + 1
          : depthFromBackground[pixelIndex];
        const visit = (neighborIndex: number) => {
          if (strictBackgroundMask[neighborIndex] || retainedForeground[neighborIndex]) return;
          if (imglyPixels[neighborIndex * 4 + 3] < minimumAlpha) return;
          if (requireOutwardProgress && depthFromBackground[neighborIndex] > currentDepth) return;
          retainedForeground[neighborIndex] = 1;
          reconstructionQueue[reconstructionQueueEnd] = neighborIndex;
          reconstructionQueueEnd += 1;
        };
        if (x > 0) visit(pixelIndex - 1);
        if (x + 1 < width) visit(pixelIndex + 1);
        if (y > 0) visit(pixelIndex - width);
        if (y + 1 < height) visit(pixelIndex + width);
      }
    };

    // Rebuild the ordinary boundary from confident IMG.LY foreground while moving
    // outward from the protected core. Then allow only very-high-confidence pixels
    // to extend connected thin structures such as straps or lace.
    reconstructBoundary(HYBRID_FOREGROUND_ALPHA, true);
    reconstructBoundary(HYBRID_THIN_DETAIL_ALPHA, false);

    const hybridBackgroundMask = new Uint8Array(pixelCount);
    let hybridForegroundCount = 0;
    for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
      hybridBackgroundMask[pixelIndex] = retainedForeground[pixelIndex] ? 0 : 1;
      if (retainedForeground[pixelIndex]) hybridForegroundCount += 1;
    }

    const spurCandidate = new Uint8Array(pixelCount);
    for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
      if (
        hybridBackgroundMask[pixelIndex] ||
        depthFromBackground[pixelIndex] === 255 ||
        depthFromBackground[pixelIndex] > boundaryDepth
      ) continue;
      const offset = pixelIndex * 4;
      const imglyAlpha = imglyPixels[offset + 3];
      if (imglyAlpha < HYBRID_FOREGROUND_ALPHA || imglyAlpha >= HYBRID_THIN_DETAIL_ALPHA) continue;
      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
      if (luminance >= SPUR_MIN_LUMINANCE && chroma <= SPUR_MAX_CHROMA) {
        spurCandidate[pixelIndex] = 1;
      }
    }

    const maximumComponentArea = Math.max(
      1,
      Math.floor(hybridForegroundCount * SPUR_MAX_COMPONENT_FOREGROUND_RATIO)
    );
    const maximumTotalRemoval = Math.max(
      1,
      Math.floor(hybridForegroundCount * SPUR_MAX_TOTAL_FOREGROUND_RATIO)
    );
    const visitedSpur = new Uint8Array(pixelCount);
    const spurQueue = new Int32Array(pixelCount);
    const removableSpurPixels: number[] = [];
    let pruningUnsafe = false;

    const sourceGradient = (firstPixelIndex: number, secondPixelIndex: number) => {
      const firstOffset = firstPixelIndex * 4;
      const secondOffset = secondPixelIndex * 4;
      return Math.hypot(
        data[firstOffset] - data[secondOffset],
        data[firstOffset + 1] - data[secondOffset + 1],
        data[firstOffset + 2] - data[secondOffset + 2]
      );
    };

    for (let startPixelIndex = 0; startPixelIndex < pixelCount && !pruningUnsafe; startPixelIndex += 1) {
      if (!spurCandidate[startPixelIndex] || visitedSpur[startPixelIndex]) continue;
      let spurQueueStart = 0;
      let spurQueueEnd = 0;
      const componentPixels: number[] = [];
      let touchesBackground = false;
      let attachesToProtectedGarment = false;
      let attachmentPixels = 0;
      let minimumX = width;
      let maximumX = 0;
      let minimumY = height;
      let maximumY = 0;
      visitedSpur[startPixelIndex] = 1;
      spurQueue[spurQueueEnd] = startPixelIndex;
      spurQueueEnd += 1;

      while (spurQueueStart < spurQueueEnd) {
        const pixelIndex = spurQueue[spurQueueStart];
        spurQueueStart += 1;
        componentPixels.push(pixelIndex);
        const x = pixelIndex % width;
        const y = Math.floor(pixelIndex / width);
        minimumX = Math.min(minimumX, x);
        maximumX = Math.max(maximumX, x);
        minimumY = Math.min(minimumY, y);
        maximumY = Math.max(maximumY, y);
        let isAttachmentPixel = false;
        const inspectNeighbor = (neighborIndex: number) => {
          if (hybridBackgroundMask[neighborIndex]) {
            touchesBackground = true;
            return;
          }
          if (!spurCandidate[neighborIndex]) {
            isAttachmentPixel = true;
            if (
              depthFromBackground[neighborIndex] === 255 ||
              imglyPixels[neighborIndex * 4 + 3] >= HYBRID_THIN_DETAIL_ALPHA
            ) attachesToProtectedGarment = true;
            return;
          }
          if (
            !visitedSpur[neighborIndex] &&
            sourceGradient(pixelIndex, neighborIndex) <= SPUR_MAX_LOCAL_GRADIENT
          ) {
            visitedSpur[neighborIndex] = 1;
            spurQueue[spurQueueEnd] = neighborIndex;
            spurQueueEnd += 1;
          }
        };
        if (x > 0) inspectNeighbor(pixelIndex - 1);
        if (x + 1 < width) inspectNeighbor(pixelIndex + 1);
        if (y > 0) inspectNeighbor(pixelIndex - width);
        if (y + 1 < height) inspectNeighbor(pixelIndex + width);
        if (isAttachmentPixel) attachmentPixels += 1;
      }

      const componentWidth = maximumX - minimumX + 1;
      const componentHeight = maximumY - minimumY + 1;
      const maximumNeckWidth = Math.max(
        2,
        Math.min(boundaryDepth * 2, Math.ceil(Math.sqrt(componentPixels.length)))
      );
      const isThinBoundarySpur = Math.min(componentWidth, componentHeight) <= boundaryDepth * 2;
      if (
        componentPixels.length <= maximumComponentArea &&
        attachmentPixels <= maximumNeckWidth &&
        touchesBackground &&
        attachesToProtectedGarment &&
        isThinBoundarySpur
      ) {
        removableSpurPixels.push(...componentPixels);
        if (removableSpurPixels.length > maximumTotalRemoval) pruningUnsafe = true;
      }
    }

    if (!pruningUnsafe && removableSpurPixels.length > 0) {
      const prunedBackgroundMask = new Uint8Array(hybridBackgroundMask);
      for (const pixelIndex of removableSpurPixels) prunedBackgroundMask[pixelIndex] = 1;
      finalBackgroundMask = prunedBackgroundMask;
    } else {
      finalBackgroundMask = hybridBackgroundMask;
    }
  } catch (error) {
    console.warn('Hybrid shadow cleanup was not usable; keeping the strict white-background result.', error);
  }

  const output = new Uint8ClampedArray(data);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const alphaIndex = pixelIndex * 4 + 3;
    output[alphaIndex] = finalBackgroundMask[pixelIndex] ? 0 : data[alphaIndex] === 0 ? 0 : 255;
  }

  // One-pixel inward feather after the binary mask is final; segmentation never uses it.
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelIndex = y * width + x;
      if (finalBackgroundMask[pixelIndex] || data[pixelIndex * 4 + 3] === 0) continue;
      let touchesBackground = false;
      for (let offsetY = -1; offsetY <= 1 && !touchesBackground; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const neighborX = x + offsetX;
          const neighborY = y + offsetY;
          if (neighborX < 0 || neighborX >= width || neighborY < 0 || neighborY >= height) continue;
          if (finalBackgroundMask[neighborY * width + neighborX]) {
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

async function runRoutedRemoval(imageSource: string, _isWhite: boolean): Promise<RoutedBackgroundRemovalResult> {
  try {
    const imageData = await loadImageData(imageSource);
      const analysis = analyzeEdgeBackground(imageData);
      if (analysis.eligible) {
      return {
        dataUrl: await strictWhiteBackgroundRemoval(imageData, analysis.color, imageSource),
        method: 'strict-white',
      };
    }
  } catch (error) {
    console.warn('Strict white-background removal was not usable; falling back to the standard remover.', error);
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

export function removeImageBackgroundByMode(
  imageSource: string,
  mode: BackgroundRemovalMode = 'standard'
): Promise<RoutedBackgroundRemovalResult> {
  if (mode === 'preserve_texture') {
    return removeImageBackgroundForItem(imageSource, false);
  }

  return removeImageBackground(imageSource).then((dataUrl) => ({ dataUrl, method: 'imgly' }));
}
