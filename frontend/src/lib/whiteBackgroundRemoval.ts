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
const MIN_BACKGROUND_RATIO = 0.1;
const MAX_BACKGROUND_RATIO = 0.98;
const MIN_EDGE_CHANNEL = 240;
const MAX_EDGE_DISTANCE_P90 = 10;
const MIN_NEAR_WHITE_EDGE_RATIO = 0.95;
const FEATHER_ALPHA = 208;
const INTERIOR_REPAIR_FOREGROUND_ALPHA = 64;
const INTERIOR_REPAIR_OPAQUE_ALPHA = 240;
const INTERIOR_REPAIR_CONFIDENT_ALPHA = 224;
const INTERIOR_REPAIR_ALPHA = 248;
const INTERIOR_REPAIR_MIN_LUMINANCE = 120;
const INTERIOR_REPAIR_MAX_LUMINANCE = 245;
const INTERIOR_REPAIR_MAX_CHROMA = 45;
const INTERIOR_REPAIR_MIN_WARMTH = 6;
const INTERIOR_REPAIR_NEIGHBOR_RADIUS = 4;
const INTERIOR_REPAIR_MIN_CONFIDENT_RATIO = 0.55;
const INTERIOR_REPAIR_MIN_COMPONENT_RATIO = 0.01;
const STRIPE_CHANNEL_MAX_WIDTH_AT_1200 = 12;
const STRIPE_CHANNEL_MAX_AREA_AT_1200 = 1200;
const STRIPE_CHANNEL_MIN_LENGTH_AT_1200 = 10;
const STRIPE_CHANNEL_MAX_ANGLE_DEGREES = 15;
const STRIPE_CHANNEL_MIN_LUMINANCE = 235;
const STRIPE_CHANNEL_MAX_CHROMA = 30;
const STRIPE_CHANNEL_SIDE_MIN_CHROMA = 18;
const PRESERVE_HYBRID_MAX_IMGLY_ALPHA = 128;
const PRESERVE_HYBRID_MIN_LUMINANCE = 190;
const PRESERVE_HYBRID_MAX_CHROMA = 22;
const PRESERVE_HYBRID_MAX_BACKGROUND_DISTANCE = 72;
const PRESERVE_HYBRID_MAX_LOCAL_GRADIENT = 18;
const PRESERVE_HYBRID_BOUNDARY_BAND_RATIO = 0.006;
const PRESERVE_HYBRID_MIN_BOUNDARY_DEPTH = 4;
const PRESERVE_HYBRID_MAX_BOUNDARY_DEPTH = 12;
const PRESERVE_HYBRID_MAX_IMAGE_RATIO = 0.006;
const PRESERVE_HYBRID_MAX_FOREGROUND_RATIO = 0.08;
const NEAR_WHITE_PROTECTION_MIN_LUMINANCE = 190;
const NEAR_WHITE_PROTECTION_MAX_LUMINANCE = 252;
const NEAR_WHITE_PROTECTION_MIN_CHROMA = 3;
const NEAR_WHITE_PROTECTION_MAX_CHROMA = 24;
const NEAR_WHITE_PROTECTION_MIN_DISTANCE = 3;
const NEAR_WHITE_PROTECTION_MAX_DISTANCE = 80;
const NEAR_WHITE_PROTECTION_ANCHOR_DISTANCE = 18;
const NEAR_WHITE_PROTECTION_MIN_COMPONENT_RATIO = 0.001;
const NEAR_WHITE_PROTECTION_MIN_DOMINANT_COMPONENT_RATIO = 0.02;
const NEAR_WHITE_PROTECTION_MIN_TOTAL_RATIO = 0.04;
const NEAR_WHITE_PROTECTION_MAX_TOTAL_RATIO = 0.65;
const NEAR_WHITE_PROTECTION_MIN_DIRECTION_COHERENCE = 0.55;
const NEAR_WHITE_PROTECTION_MIN_DIRECTION_ALIGNMENT = 0.85;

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
        reject(
          error instanceof Error ? error : new Error('Could not inspect the image background.'),
        );
      }
    };
    image.onerror = () => reject(new Error('Could not decode the image background.'));
    image.src = imageSource;
  });
}

function analyzeEdgeBackground(imageData: ImageData): EdgeBackgroundAnalysis {
  const { data, width, height } = imageData;
  const depth = Math.max(
    1,
    Math.min(Math.ceil(Math.min(width, height) * 0.01), Math.ceil(Math.min(width, height) / 4)),
  );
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
    Math.hypot(pixel.r - color.r, pixel.g - color.g, pixel.b - color.b),
  );
  const nearWhiteRatio =
    samples.filter((pixel) => pixel.r >= 235 && pixel.g >= 235 && pixel.b >= 235).length /
    samples.length;
  const distanceP90 = percentile(distances, 0.9);
  const eligible =
    color.r >= MIN_EDGE_CHANNEL &&
    color.g >= MIN_EDGE_CHANNEL &&
    color.b >= MIN_EDGE_CHANNEL &&
    distanceP90 <= MAX_EDGE_DISTANCE_P90 &&
    nearWhiteRatio >= MIN_NEAR_WHITE_EDGE_RATIO;

  return { color, distanceP90, nearWhiteRatio, eligible };
}

/**
 * Repairs only thin, source-light vertical stripe channels that the strict
 * background flood reached from outside. Every repaired scanline remains
 * bracketed by retained chromatic fabric, so this cannot grow the silhouette.
 */
function repairPreserveStripeChannels(
  source: Uint8ClampedArray,
  backgroundMask: Uint8Array,
  width: number,
  height: number,
): { mask: Uint8Array; repairedPixels: number } {
  let minimumX = width;
  let minimumY = height;
  let maximumX = -1;
  let maximumY = -1;
  for (let pixelIndex = 0; pixelIndex < width * height; pixelIndex += 1) {
    if (backgroundMask[pixelIndex] || source[pixelIndex * 4 + 3] === 0) continue;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    minimumX = Math.min(minimumX, x);
    maximumX = Math.max(maximumX, x);
    minimumY = Math.min(minimumY, y);
    maximumY = Math.max(maximumY, y);
  }
  if (maximumX < minimumX || maximumY < minimumY) {
    return { mask: backgroundMask, repairedPixels: 0 };
  }

  const foregroundWidth = maximumX - minimumX + 1;
  const foregroundHeight = maximumY - minimumY + 1;
  const scale = Math.max(0.5, Math.min(1.5, Math.min(width, height) / 1200));
  const maximumRunWidth = Math.max(3, Math.round(STRIPE_CHANNEL_MAX_WIDTH_AT_1200 * scale));
  const maximumComponentArea = Math.max(
    maximumRunWidth * 2,
    Math.round(STRIPE_CHANNEL_MAX_AREA_AT_1200 * scale * scale),
  );
  const minimumComponentLength = Math.max(
    maximumRunWidth + 2,
    Math.round(STRIPE_CHANNEL_MIN_LENGTH_AT_1200 * scale),
  );
  const centerX = (minimumX + maximumX) / 2;
  const candidate = new Uint8Array(width * height);

  const sourceProperties = (pixelIndex: number) => {
    const offset = pixelIndex * 4;
    const red = source[offset];
    const green = source[offset + 1];
    const blue = source[offset + 2];
    return {
      luminance: 0.2126 * red + 0.7152 * green + 0.0722 * blue,
      chroma: Math.max(red, green, blue) - Math.min(red, green, blue),
    };
  };
  const isProtectedZone = (x: number, y: number) => {
    const relativeX = (x - minimumX) / foregroundWidth;
    const relativeY = (y - minimumY) / foregroundHeight;
    const isCenterOpening = Math.abs(x - centerX) <= foregroundWidth * 0.055 && relativeY <= 0.7;
    const isCentralNeckline = Math.abs(x - centerX) <= foregroundWidth * 0.1 && relativeY <= 0.24;
    const isCuff = relativeY >= 0.6 && (relativeX <= 0.22 || relativeX >= 0.78);
    const isHem = relativeY >= 0.9;
    return isCenterOpening || isCentralNeckline || isCuff || isHem;
  };

  for (let y = minimumY + 1; y < maximumY; y += 1) {
    let x = minimumX + 1;
    while (x < maximumX) {
      const startX = x;
      const startPixelIndex = y * width + startX;
      const startProperties = sourceProperties(startPixelIndex);
      if (
        !backgroundMask[startPixelIndex] ||
        source[startPixelIndex * 4 + 3] === 0 ||
        startProperties.luminance < STRIPE_CHANNEL_MIN_LUMINANCE ||
        startProperties.chroma > STRIPE_CHANNEL_MAX_CHROMA ||
        isProtectedZone(startX, y)
      ) {
        x += 1;
        continue;
      }

      while (x < maximumX) {
        const pixelIndex = y * width + x;
        const properties = sourceProperties(pixelIndex);
        if (
          !backgroundMask[pixelIndex] ||
          source[pixelIndex * 4 + 3] === 0 ||
          properties.luminance < STRIPE_CHANNEL_MIN_LUMINANCE ||
          properties.chroma > STRIPE_CHANNEL_MAX_CHROMA ||
          isProtectedZone(x, y)
        )
          break;
        x += 1;
      }

      const runWidth = x - startX;
      if (runWidth <= 0 || runWidth > maximumRunWidth) continue;
      const leftPixelIndex = y * width + startX - 1;
      const rightPixelIndex = y * width + x;
      if (backgroundMask[leftPixelIndex] || backgroundMask[rightPixelIndex]) continue;
      const leftProperties = sourceProperties(leftPixelIndex);
      const rightProperties = sourceProperties(rightPixelIndex);
      if (
        leftProperties.chroma < STRIPE_CHANNEL_SIDE_MIN_CHROMA ||
        rightProperties.chroma < STRIPE_CHANNEL_SIDE_MIN_CHROMA
      )
        continue;
      for (let runX = startX; runX < x; runX += 1) {
        candidate[y * width + runX] = 1;
      }
    }
  }

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const repairedMask = new Uint8Array(backgroundMask);
  let repairedPixels = 0;

  for (let startPixelIndex = 0; startPixelIndex < candidate.length; startPixelIndex += 1) {
    if (!candidate[startPixelIndex] || visited[startPixelIndex]) continue;
    let queueStart = 0;
    let queueEnd = 0;
    const componentPixels: number[] = [];
    let componentMinimumX = width;
    let componentMaximumX = 0;
    let componentMinimumY = height;
    let componentMaximumY = 0;
    let sumX = 0;
    let sumY = 0;
    let sumYY = 0;
    let sumXY = 0;
    visited[startPixelIndex] = 1;
    queue[queueEnd++] = startPixelIndex;

    while (queueStart < queueEnd) {
      const pixelIndex = queue[queueStart++];
      componentPixels.push(pixelIndex);
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      componentMinimumX = Math.min(componentMinimumX, x);
      componentMaximumX = Math.max(componentMaximumX, x);
      componentMinimumY = Math.min(componentMinimumY, y);
      componentMaximumY = Math.max(componentMaximumY, y);
      sumX += x;
      sumY += y;
      sumYY += y * y;
      sumXY += x * y;

      // A source stripe can briefly cross a darker stitch or anti-aliased row.
      // Join only near-vertical candidate fragments across at most two such rows;
      // the skipped pixels themselves are never repaired.
      for (let offsetY = -3; offsetY <= 3; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          if (offsetX === 0 && offsetY === 0) continue;
          const neighborX = x + offsetX;
          const neighborY = y + offsetY;
          if (neighborX < 0 || neighborX >= width || neighborY < 0 || neighborY >= height) continue;
          const neighborIndex = neighborY * width + neighborX;
          if (!candidate[neighborIndex] || visited[neighborIndex]) continue;
          visited[neighborIndex] = 1;
          queue[queueEnd++] = neighborIndex;
        }
      }
    }

    const componentWidth = componentMaximumX - componentMinimumX + 1;
    const componentHeight = componentMaximumY - componentMinimumY + 1;
    const count = componentPixels.length;
    const covarianceXY = sumXY - (sumX * sumY) / count;
    const varianceY = sumYY - (sumY * sumY) / count;
    const angleFromVertical =
      (Math.atan(Math.abs(covarianceXY) / Math.max(1, varianceY)) * 180) / Math.PI;
    const maximumDriftWidth = maximumRunWidth * 5;
    const terminalSupport = (terminalY: number, direction: number) => {
      const supportY = terminalY + direction;
      if (supportY < minimumY || supportY > maximumY) return 0;
      let foregroundCount = 0;
      let sampleCount = 0;
      for (let x = componentMinimumX; x <= componentMaximumX; x += 1) {
        sampleCount += 1;
        if (!backgroundMask[supportY * width + x]) foregroundCount += 1;
      }
      return sampleCount > 0 ? foregroundCount / sampleCount : 0;
    };
    if (
      count > maximumComponentArea ||
      componentHeight < minimumComponentLength ||
      componentHeight < componentWidth * 2 ||
      componentWidth > maximumDriftWidth ||
      angleFromVertical > STRIPE_CHANNEL_MAX_ANGLE_DEGREES
    )
      continue;
    if (
      terminalSupport(componentMinimumY, -1) < 0.35 &&
      terminalSupport(componentMaximumY, 1) < 0.35
    )
      continue;

    for (const pixelIndex of componentPixels) repairedMask[pixelIndex] = 0;
    repairedPixels += componentPixels.length;
  }

  return repairedPixels > 0
    ? { mask: repairedMask, repairedPixels }
    : { mask: backgroundMask, repairedPixels: 0 };
}

/**
 * Uses IMG.LY only as corroborating evidence for diffuse exterior residue.
 * The Preserve mask remains authoritative: deep/structured foreground and all
 * existing negative-space components are frozen before this cleanup runs.
 */
async function applyPreserveHybridExteriorEvidence(
  source: Uint8ClampedArray,
  preserveBackgroundMask: Uint8Array,
  width: number,
  height: number,
  background: EdgeBackgroundAnalysis['color'],
  imageSource: string,
): Promise<Uint8Array> {
  const imglyImageData = await loadImageData(await removeImageBackground(imageSource));
  if (imglyImageData.width !== width || imglyImageData.height !== height) {
    throw new Error('Preserve hybrid masks have incompatible dimensions.');
  }

  const pixelCount = width * height;
  const exteriorBackground = new Uint8Array(pixelCount);
  const exteriorQueue = new Int32Array(pixelCount);
  let exteriorQueueStart = 0;
  let exteriorQueueEnd = 0;
  const enqueueExterior = (pixelIndex: number) => {
    if (!preserveBackgroundMask[pixelIndex] || exteriorBackground[pixelIndex]) return;
    exteriorBackground[pixelIndex] = 1;
    exteriorQueue[exteriorQueueEnd++] = pixelIndex;
  };

  for (let x = 0; x < width; x += 1) {
    enqueueExterior(x);
    enqueueExterior((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueueExterior(y * width);
    enqueueExterior(y * width + width - 1);
  }
  while (exteriorQueueStart < exteriorQueueEnd) {
    const pixelIndex = exteriorQueue[exteriorQueueStart++];
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) enqueueExterior(pixelIndex - 1);
    if (x + 1 < width) enqueueExterior(pixelIndex + 1);
    if (y > 0) enqueueExterior(pixelIndex - width);
    if (y + 1 < height) enqueueExterior(pixelIndex + width);
  }

  const boundaryDepth = Math.max(
    PRESERVE_HYBRID_MIN_BOUNDARY_DEPTH,
    Math.min(
      PRESERVE_HYBRID_MAX_BOUNDARY_DEPTH,
      Math.round(Math.min(width, height) * PRESERVE_HYBRID_BOUNDARY_BAND_RATIO),
    ),
  );
  const depthFromExterior = new Uint8Array(pixelCount);
  depthFromExterior.fill(255);
  const depthQueue = new Int32Array(pixelCount);
  let depthQueueStart = 0;
  let depthQueueEnd = 0;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (!exteriorBackground[pixelIndex]) continue;
    depthFromExterior[pixelIndex] = 0;
    depthQueue[depthQueueEnd++] = pixelIndex;
  }
  while (depthQueueStart < depthQueueEnd) {
    const pixelIndex = depthQueue[depthQueueStart++];
    const depth = depthFromExterior[pixelIndex];
    if (depth >= boundaryDepth) continue;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    const visit = (neighborIndex: number) => {
      if (depthFromExterior[neighborIndex] !== 255) return;
      depthFromExterior[neighborIndex] = depth + 1;
      depthQueue[depthQueueEnd++] = neighborIndex;
    };
    if (x > 0) visit(pixelIndex - 1);
    if (x + 1 < width) visit(pixelIndex + 1);
    if (y > 0) visit(pixelIndex - width);
    if (y + 1 < height) visit(pixelIndex + width);
  }

  const sourceProperties = (pixelIndex: number) => {
    const offset = pixelIndex * 4;
    const red = source[offset];
    const green = source[offset + 1];
    const blue = source[offset + 2];
    return {
      red,
      green,
      blue,
      luminance: 0.2126 * red + 0.7152 * green + 0.0722 * blue,
      chroma: Math.max(red, green, blue) - Math.min(red, green, blue),
      backgroundDistance: Math.hypot(red - background.r, green - background.g, blue - background.b),
    };
  };
  const localGradient = (pixelIndex: number) => {
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    const properties = sourceProperties(pixelIndex);
    let maximumGradient = 0;
    const inspect = (neighborIndex: number) => {
      const neighbor = sourceProperties(neighborIndex);
      maximumGradient = Math.max(
        maximumGradient,
        Math.hypot(
          properties.red - neighbor.red,
          properties.green - neighbor.green,
          properties.blue - neighbor.blue,
        ),
      );
    };
    if (x > 0) inspect(pixelIndex - 1);
    if (x + 1 < width) inspect(pixelIndex + 1);
    if (y > 0) inspect(pixelIndex - width);
    if (y + 1 < height) inspect(pixelIndex + width);
    return maximumGradient;
  };

  // Deep, chromatic, dark, or source-edge foreground is authoritative garment.
  const authoritativeGarment = new Uint8Array(pixelCount);
  let preserveForegroundCount = 0;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (preserveBackgroundMask[pixelIndex]) continue;
    preserveForegroundCount += 1;
    const properties = sourceProperties(pixelIndex);
    const depth = depthFromExterior[pixelIndex];
    if (
      depth === 255 ||
      depth > boundaryDepth ||
      properties.luminance < PRESERVE_HYBRID_MIN_LUMINANCE ||
      properties.chroma > PRESERVE_HYBRID_MAX_CHROMA ||
      properties.backgroundDistance > PRESERVE_HYBRID_MAX_BACKGROUND_DISTANCE ||
      localGradient(pixelIndex) > PRESERVE_HYBRID_MAX_LOCAL_GRADIENT
    ) {
      authoritativeGarment[pixelIndex] = 1;
    }
  }

  // Protect thin/repeated garment structure when strong garment evidence exists
  // on opposing sides. This keeps stripes, mesh threads, lace, and straps from
  // becoming removable merely because they lie in the exterior boundary band.
  const hasOpposingGarmentSupport = (pixelIndex: number) => {
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    const supported = (offsetX: number, offsetY: number) => {
      for (let distance = 1; distance <= 3; distance += 1) {
        const neighborX = x + offsetX * distance;
        const neighborY = y + offsetY * distance;
        if (neighborX < 0 || neighborX >= width || neighborY < 0 || neighborY >= height) break;
        if (authoritativeGarment[neighborY * width + neighborX]) return true;
      }
      return false;
    };
    return (supported(-1, 0) && supported(1, 0)) || (supported(0, -1) && supported(0, 1));
  };

  const ambiguousCandidate = new Uint8Array(pixelCount);
  const imglyPixels = imglyImageData.data;
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (
      preserveBackgroundMask[pixelIndex] ||
      authoritativeGarment[pixelIndex] ||
      depthFromExterior[pixelIndex] === 0 ||
      depthFromExterior[pixelIndex] === 255 ||
      depthFromExterior[pixelIndex] > boundaryDepth ||
      imglyPixels[pixelIndex * 4 + 3] > PRESERVE_HYBRID_MAX_IMGLY_ALPHA ||
      hasOpposingGarmentSupport(pixelIndex)
    )
      continue;
    const properties = sourceProperties(pixelIndex);
    if (
      properties.luminance >= PRESERVE_HYBRID_MIN_LUMINANCE &&
      properties.chroma <= PRESERVE_HYBRID_MAX_CHROMA &&
      properties.backgroundDistance <= PRESERVE_HYBRID_MAX_BACKGROUND_DISTANCE &&
      localGradient(pixelIndex) <= PRESERVE_HYBRID_MAX_LOCAL_GRADIENT
    ) {
      ambiguousCandidate[pixelIndex] = 1;
    }
  }

  // Only candidates reached from the already frozen exterior background may be
  // removed. Enclosed holes and all other negative-space components are untouched.
  const removable = new Uint8Array(pixelCount);
  const removalQueue = new Int32Array(pixelCount);
  let removalQueueStart = 0;
  let removalQueueEnd = 0;
  const enqueueRemoval = (pixelIndex: number) => {
    if (!ambiguousCandidate[pixelIndex] || removable[pixelIndex]) return;
    removable[pixelIndex] = 1;
    removalQueue[removalQueueEnd++] = pixelIndex;
  };
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (!ambiguousCandidate[pixelIndex]) continue;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (
      (x > 0 && exteriorBackground[pixelIndex - 1]) ||
      (x + 1 < width && exteriorBackground[pixelIndex + 1]) ||
      (y > 0 && exteriorBackground[pixelIndex - width]) ||
      (y + 1 < height && exteriorBackground[pixelIndex + width])
    )
      enqueueRemoval(pixelIndex);
  }
  while (removalQueueStart < removalQueueEnd) {
    const pixelIndex = removalQueue[removalQueueStart++];
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (x > 0) enqueueRemoval(pixelIndex - 1);
    if (x + 1 < width) enqueueRemoval(pixelIndex + 1);
    if (y > 0) enqueueRemoval(pixelIndex - width);
    if (y + 1 < height) enqueueRemoval(pixelIndex + width);
  }

  const maximumRemoval = Math.max(
    1,
    Math.floor(
      Math.min(
        pixelCount * PRESERVE_HYBRID_MAX_IMAGE_RATIO,
        preserveForegroundCount * PRESERVE_HYBRID_MAX_FOREGROUND_RATIO,
      ),
    ),
  );
  if (removalQueueEnd === 0 || removalQueueEnd > maximumRemoval) {
    return preserveBackgroundMask;
  }

  const hybridBackgroundMask = new Uint8Array(preserveBackgroundMask);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (removable[pixelIndex]) hybridBackgroundMask[pixelIndex] = 1;
  }
  return hybridBackgroundMask;
}

/**
 * Repairs only soft, warm-neutral texture pixels safely inside IMG.LY's existing
 * foreground. Fully transparent pixels and the silhouette boundary are never
 * changed, so this cannot grow the cutout or restore an exterior shadow.
 */
async function repairLightKnitInteriorAlpha(
  imageSource: string,
  cutoutDataUrl: string,
): Promise<string> {
  const [source, cutout] = await Promise.all([
    loadImageData(imageSource),
    loadImageData(cutoutDataUrl),
  ]);
  if (source.width !== cutout.width || source.height !== cutout.height) return cutoutDataUrl;

  const { width, height } = cutout;
  const pixelCount = width * height;
  const labels = new Int32Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let componentId = 0;
  let largestComponentId = 0;
  let largestComponentSize = 0;

  for (let start = 0; start < pixelCount; start += 1) {
    if (labels[start] || cutout.data[start * 4 + 3] < INTERIOR_REPAIR_FOREGROUND_ALPHA) continue;
    componentId += 1;
    let queueStart = 0;
    let queueEnd = 0;
    let componentSize = 0;
    labels[start] = componentId;
    queue[queueEnd++] = start;
    while (queueStart < queueEnd) {
      const pixelIndex = queue[queueStart++];
      componentSize += 1;
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      const visit = (neighborIndex: number) => {
        if (
          labels[neighborIndex] ||
          cutout.data[neighborIndex * 4 + 3] < INTERIOR_REPAIR_FOREGROUND_ALPHA
        )
          return;
        labels[neighborIndex] = componentId;
        queue[queueEnd++] = neighborIndex;
      };
      if (x > 0) visit(pixelIndex - 1);
      if (x + 1 < width) visit(pixelIndex + 1);
      if (y > 0) visit(pixelIndex - width);
      if (y + 1 < height) visit(pixelIndex + width);
    }
    if (componentSize > largestComponentSize) {
      largestComponentSize = componentSize;
      largestComponentId = componentId;
    }
  }
  if (!largestComponentId) return cutoutDataUrl;

  let safeInterior = new Uint8Array(pixelCount);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (labels[pixelIndex] === largestComponentId) safeInterior[pixelIndex] = 1;
  }
  const boundaryDepth = Math.max(4, Math.min(8, Math.round(Math.min(width, height) * 0.006)));
  for (let depth = 0; depth < boundaryDepth; depth += 1) {
    const eroded = new Uint8Array(pixelCount);
    for (let y = 1; y + 1 < height; y += 1) {
      for (let x = 1; x + 1 < width; x += 1) {
        const pixelIndex = y * width + x;
        if (
          safeInterior[pixelIndex] &&
          safeInterior[pixelIndex - 1] &&
          safeInterior[pixelIndex + 1] &&
          safeInterior[pixelIndex - width] &&
          safeInterior[pixelIndex + width]
        ) {
          eroded[pixelIndex] = 1;
        }
      }
    }
    safeInterior = eroded;
  }

  const integralWidth = width + 1;
  const confidentIntegral = new Int32Array(integralWidth * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowTotal = 0;
    for (let x = 0; x < width; x += 1) {
      const pixelIndex = y * width + x;
      rowTotal += cutout.data[pixelIndex * 4 + 3] >= INTERIOR_REPAIR_CONFIDENT_ALPHA ? 1 : 0;
      confidentIntegral[(y + 1) * integralWidth + x + 1] =
        confidentIntegral[y * integralWidth + x + 1] + rowTotal;
    }
  }
  const confidentRatioAround = (x: number, y: number) => {
    const x0 = Math.max(0, x - INTERIOR_REPAIR_NEIGHBOR_RADIUS);
    const y0 = Math.max(0, y - INTERIOR_REPAIR_NEIGHBOR_RADIUS);
    const x1 = Math.min(width - 1, x + INTERIOR_REPAIR_NEIGHBOR_RADIUS);
    const y1 = Math.min(height - 1, y + INTERIOR_REPAIR_NEIGHBOR_RADIUS);
    const confidentCount =
      confidentIntegral[(y1 + 1) * integralWidth + x1 + 1] -
      confidentIntegral[y0 * integralWidth + x1 + 1] -
      confidentIntegral[(y1 + 1) * integralWidth + x0] +
      confidentIntegral[y0 * integralWidth + x0];
    return confidentCount / ((x1 - x0 + 1) * (y1 - y0 + 1));
  };

  const repairCandidates: number[] = [];
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (!safeInterior[pixelIndex]) continue;
    const alphaIndex = pixelIndex * 4 + 3;
    const alpha = cutout.data[alphaIndex];
    if (alpha < INTERIOR_REPAIR_FOREGROUND_ALPHA || alpha >= INTERIOR_REPAIR_OPAQUE_ALPHA) continue;
    const red = source.data[alphaIndex - 3];
    const green = source.data[alphaIndex - 2];
    const blue = source.data[alphaIndex - 1];
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    if (
      luminance < INTERIOR_REPAIR_MIN_LUMINANCE ||
      luminance > INTERIOR_REPAIR_MAX_LUMINANCE ||
      chroma > INTERIOR_REPAIR_MAX_CHROMA ||
      red < green ||
      green < blue ||
      red - blue < INTERIOR_REPAIR_MIN_WARMTH
    )
      continue;
    const x = pixelIndex % width;
    const y = Math.floor(pixelIndex / width);
    if (confidentRatioAround(x, y) < INTERIOR_REPAIR_MIN_CONFIDENT_RATIO) continue;
    repairCandidates.push(pixelIndex);
  }

  if (repairCandidates.length < largestComponentSize * INTERIOR_REPAIR_MIN_COMPONENT_RATIO)
    return cutoutDataUrl;
  const output = new Uint8ClampedArray(cutout.data);
  for (const pixelIndex of repairCandidates) {
    output[pixelIndex * 4 + 3] = Math.max(output[pixelIndex * 4 + 3], INTERIOR_REPAIR_ALPHA);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return cutoutDataUrl;
  context.putImageData(new ImageData(output, width, height), 0, 0);
  return canvas.toDataURL('image/png');
}

interface NearWhiteProtectionComponent {
  id: number;
  area: number;
  direction: [number, number, number];
  directionCoherence: number;
}

/**
 * Stage 2: finds a coherent, source-supported near-white garment surface before
 * either background flood runs. The mask contains source pixels only: it never
 * closes holes, dilates a silhouette, or invents foreground beyond the source.
 */
function buildProtectedNearWhiteGarmentMask(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  background: EdgeBackgroundAnalysis['color'],
): Uint8Array {
  const pixelCount = width * height;
  const candidate = new Uint8Array(pixelCount);
  const anchor = new Uint8Array(pixelCount);
  const labels = new Int32Array(pixelCount);
  const minimumComponentArea = Math.max(
    64,
    Math.floor(pixelCount * NEAR_WHITE_PROTECTION_MIN_COMPONENT_RATIO),
  );

  const tintDirection = (red: number, green: number, blue: number) => {
    const mean = (red + green + blue) / 3;
    const tintRed = red - mean;
    const tintGreen = green - mean;
    const tintBlue = blue - mean;
    const magnitude = Math.hypot(tintRed, tintGreen, tintBlue);
    if (magnitude < 1) return null;
    return [tintRed / magnitude, tintGreen / magnitude, tintBlue / magnitude] as const;
  };

  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    const offset = pixelIndex * 4;
    if (data[offset + 3] === 0) continue;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    const backgroundDistance = Math.hypot(
      red - background.r,
      green - background.g,
      blue - background.b,
    );
    if (
      luminance < NEAR_WHITE_PROTECTION_MIN_LUMINANCE ||
      luminance > NEAR_WHITE_PROTECTION_MAX_LUMINANCE ||
      chroma < NEAR_WHITE_PROTECTION_MIN_CHROMA ||
      chroma > NEAR_WHITE_PROTECTION_MAX_CHROMA ||
      backgroundDistance < NEAR_WHITE_PROTECTION_MIN_DISTANCE ||
      backgroundDistance > NEAR_WHITE_PROTECTION_MAX_DISTANCE ||
      !tintDirection(red, green, blue)
    )
      continue;
    candidate[pixelIndex] = 1;
    if (backgroundDistance >= NEAR_WHITE_PROTECTION_ANCHOR_DISTANCE) anchor[pixelIndex] = 1;
  }

  const queue = new Int32Array(pixelCount);
  const components: NearWhiteProtectionComponent[] = [];
  let componentId = 0;
  const minimumSpan = Math.max(6, Math.round(Math.min(width, height) * 0.03));

  for (let startPixelIndex = 0; startPixelIndex < pixelCount; startPixelIndex += 1) {
    if (!candidate[startPixelIndex] || labels[startPixelIndex]) continue;
    componentId += 1;
    let queueStart = 0;
    let queueEnd = 0;
    let anchorCount = 0;
    let directionRed = 0;
    let directionGreen = 0;
    let directionBlue = 0;
    let minimumX = width;
    let maximumX = -1;
    let minimumY = height;
    let maximumY = -1;
    let touchesImageBoundary = false;
    const componentPixels: number[] = [];
    labels[startPixelIndex] = componentId;
    queue[queueEnd++] = startPixelIndex;

    while (queueStart < queueEnd) {
      const pixelIndex = queue[queueStart++];
      componentPixels.push(pixelIndex);
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      minimumX = Math.min(minimumX, x);
      maximumX = Math.max(maximumX, x);
      minimumY = Math.min(minimumY, y);
      maximumY = Math.max(maximumY, y);
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) touchesImageBoundary = true;
      if (anchor[pixelIndex]) {
        const offset = pixelIndex * 4;
        const direction = tintDirection(data[offset], data[offset + 1], data[offset + 2]);
        if (direction) {
          directionRed += direction[0];
          directionGreen += direction[1];
          directionBlue += direction[2];
          anchorCount += 1;
        }
      }
      const visit = (neighborIndex: number) => {
        if (!candidate[neighborIndex] || labels[neighborIndex]) return;
        labels[neighborIndex] = componentId;
        queue[queueEnd++] = neighborIndex;
      };
      if (x > 0) visit(pixelIndex - 1);
      if (x + 1 < width) visit(pixelIndex + 1);
      if (y > 0) visit(pixelIndex - width);
      if (y + 1 < height) visit(pixelIndex + width);
    }

    const area = componentPixels.length;
    const componentWidth = maximumX - minimumX + 1;
    const componentHeight = maximumY - minimumY + 1;
    if (
      touchesImageBoundary ||
      area < minimumComponentArea ||
      anchorCount < Math.max(16, Math.floor(area * 0.01)) ||
      componentWidth < minimumSpan ||
      componentHeight < minimumSpan ||
      area / (componentWidth * componentHeight) < 0.08
    )
      continue;

    const rowMinimum = new Int32Array(componentHeight);
    const rowMaximum = new Int32Array(componentHeight);
    const columnMinimum = new Int32Array(componentWidth);
    const columnMaximum = new Int32Array(componentWidth);
    rowMinimum.fill(width);
    rowMaximum.fill(-1);
    columnMinimum.fill(height);
    columnMaximum.fill(-1);
    for (const pixelIndex of componentPixels) {
      const x = pixelIndex % width;
      const y = Math.floor(pixelIndex / width);
      const localY = y - minimumY;
      const localX = x - minimumX;
      rowMinimum[localY] = Math.min(rowMinimum[localY], x);
      rowMaximum[localY] = Math.max(rowMaximum[localY], x);
      columnMinimum[localX] = Math.min(columnMinimum[localX], y);
      columnMaximum[localX] = Math.max(columnMaximum[localX], y);
    }
    const minimumSupportedRowSpan = Math.max(6, Math.floor(componentWidth * 0.2));
    const minimumSupportedColumnSpan = Math.max(6, Math.floor(componentHeight * 0.2));
    let supportedRows = 0;
    let supportedColumns = 0;
    for (let row = 0; row < componentHeight; row += 1) {
      if (rowMaximum[row] - rowMinimum[row] + 1 >= minimumSupportedRowSpan) supportedRows += 1;
    }
    for (let column = 0; column < componentWidth; column += 1) {
      if (columnMaximum[column] - columnMinimum[column] + 1 >= minimumSupportedColumnSpan) {
        supportedColumns += 1;
      }
    }
    const hasScanlineSupport =
      supportedRows >= Math.max(4, Math.floor(componentHeight * 0.2)) &&
      supportedColumns >= Math.max(4, Math.floor(componentWidth * 0.2));
    if (!hasScanlineSupport) continue;

    const directionMagnitude = Math.hypot(directionRed, directionGreen, directionBlue);
    if (!directionMagnitude) continue;
    components.push({
      id: componentId,
      area,
      direction: [
        directionRed / directionMagnitude,
        directionGreen / directionMagnitude,
        directionBlue / directionMagnitude,
      ],
      directionCoherence: directionMagnitude / anchorCount,
    });
  }

  if (components.length === 0) return new Uint8Array(pixelCount);
  components.sort((first, second) => second.area - first.area);
  const dominant = components[0];
  if (
    dominant.area / pixelCount < NEAR_WHITE_PROTECTION_MIN_DOMINANT_COMPONENT_RATIO ||
    dominant.directionCoherence < NEAR_WHITE_PROTECTION_MIN_DIRECTION_COHERENCE
  ) {
    return new Uint8Array(pixelCount);
  }
  const acceptedIds = new Set<number>();
  let protectedCount = 0;
  for (const component of components) {
    const alignment =
      component.direction[0] * dominant.direction[0] +
      component.direction[1] * dominant.direction[1] +
      component.direction[2] * dominant.direction[2];
    if (
      component.directionCoherence >= NEAR_WHITE_PROTECTION_MIN_DIRECTION_COHERENCE &&
      alignment >= NEAR_WHITE_PROTECTION_MIN_DIRECTION_ALIGNMENT
    ) {
      acceptedIds.add(component.id);
      protectedCount += component.area;
    }
  }
  const protectedRatio = protectedCount / pixelCount;
  if (
    protectedRatio < NEAR_WHITE_PROTECTION_MIN_TOTAL_RATIO ||
    protectedRatio > NEAR_WHITE_PROTECTION_MAX_TOTAL_RATIO
  )
    return new Uint8Array(pixelCount);

  const protectedMask = new Uint8Array(pixelCount);
  for (let pixelIndex = 0; pixelIndex < pixelCount; pixelIndex += 1) {
    if (acceptedIds.has(labels[pixelIndex])) protectedMask[pixelIndex] = 1;
  }
  return protectedMask;
}

async function strictWhiteBackgroundRemoval(
  imageData: ImageData,
  background: EdgeBackgroundAnalysis['color'],
  imageSource: string,
  useHybridBoundaryReconstruction = true,
): Promise<string> {
  const { data, width, height } = imageData;
  const pixelCount = width * height;
  const protectedNearWhiteGarment = buildProtectedNearWhiteGarmentMask(
    data,
    width,
    height,
    background,
  );
  const backgroundMask = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let queueStart = 0;
  let queueEnd = 0;

  const enqueue = (pixelIndex: number, allowSoftShadow: boolean) => {
    if (backgroundMask[pixelIndex] || protectedNearWhiteGarment[pixelIndex]) return;
    const offset = pixelIndex * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const distance = Math.hypot(red - background.r, green - background.g, blue - background.b);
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
    throw new Error(
      `Strict white-background removal produced an implausible background ratio (${backgroundRatio.toFixed(3)}).`,
    );
  }

  const baseForegroundCount = pixelCount - queueEnd;
  const maxBandDepth = Math.max(
    2,
    Math.min(
      EXTERIOR_SHADOW_MAX_BAND_DEPTH,
      Math.round(Math.min(width, height) * EXTERIOR_SHADOW_BAND_RATIO),
    ),
  );
  const maxAdditionalBackground = Math.max(
    1,
    Math.floor(
      Math.min(
        pixelCount * EXTERIOR_SHADOW_MAX_IMAGE_RATIO,
        baseForegroundCount * EXTERIOR_SHADOW_MAX_FOREGROUND_RATIO,
      ),
    ),
  );
  const expandedBackgroundMask = new Uint8Array(backgroundMask);
  const shadowQueue = new Int32Array(pixelCount);
  const shadowDepth = new Uint8Array(pixelCount);
  let shadowQueueStart = 0;
  let shadowQueueEnd = 0;
  let additionalBackgroundCount = 0;
  let unsafeShadowExpansion = false;

  const enqueueExteriorShadow = (
    pixelIndex: number,
    fromPixelIndex: number,
    depth: number,
  ): boolean => {
    if (
      depth > maxBandDepth ||
      expandedBackgroundMask[pixelIndex] ||
      protectedNearWhiteGarment[pixelIndex]
    )
      return false;
    const offset = pixelIndex * 4;
    const fromOffset = fromPixelIndex * 4;
    const red = data[offset];
    const green = data[offset + 1];
    const blue = data[offset + 2];
    const distance = Math.hypot(red - background.r, green - background.g, blue - background.b);
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    const chroma = Math.max(red, green, blue) - Math.min(red, green, blue);
    const localGradient = Math.hypot(
      red - data[fromOffset],
      green - data[fromOffset + 1],
      blue - data[fromOffset + 2],
    );
    if (
      distance > EXTERIOR_SHADOW_BACKGROUND_THRESHOLD ||
      luminance < EXTERIOR_SHADOW_MIN_LUMINANCE ||
      chroma > EXTERIOR_SHADOW_MAX_CHROMA ||
      localGradient > EXTERIOR_SHADOW_MAX_LOCAL_GRADIENT
    )
      return false;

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
        if (
          neighborIndex >= 0 &&
          backgroundMask[neighborIndex] &&
          enqueueExteriorShadow(pixelIndex, neighborIndex, 1)
        )
          break;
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

  if (useHybridBoundaryReconstruction) {
    try {
      const imglyImageData = await loadImageData(await removeImageBackground(imageSource));
      if (imglyImageData.width !== width || imglyImageData.height !== height) {
        throw new Error('Hybrid background-removal masks have incompatible dimensions.');
      }

      const boundaryDepth = Math.max(
        HYBRID_BOUNDARY_MIN_DEPTH,
        Math.min(
          HYBRID_BOUNDARY_MAX_DEPTH,
          Math.round(Math.min(width, height) * HYBRID_BOUNDARY_BAND_RATIO),
        ),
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
          if (strictBackgroundMask[neighborIndex] || depthFromBackground[neighborIndex] !== 255)
            return;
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
          const currentDepth =
            depthFromBackground[pixelIndex] === 255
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
        )
          continue;
        const offset = pixelIndex * 4;
        const imglyAlpha = imglyPixels[offset + 3];
        if (imglyAlpha < HYBRID_FOREGROUND_ALPHA || imglyAlpha >= HYBRID_THIN_DETAIL_ALPHA)
          continue;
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
        Math.floor(hybridForegroundCount * SPUR_MAX_COMPONENT_FOREGROUND_RATIO),
      );
      const maximumTotalRemoval = Math.max(
        1,
        Math.floor(hybridForegroundCount * SPUR_MAX_TOTAL_FOREGROUND_RATIO),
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
          data[firstOffset + 2] - data[secondOffset + 2],
        );
      };

      for (
        let startPixelIndex = 0;
        startPixelIndex < pixelCount && !pruningUnsafe;
        startPixelIndex += 1
      ) {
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
              )
                attachesToProtectedGarment = true;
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
          Math.min(boundaryDepth * 2, Math.ceil(Math.sqrt(componentPixels.length))),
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
      console.warn(
        'Hybrid shadow cleanup was not usable; keeping the strict white-background result.',
        error,
      );
    }
  }

  if (!useHybridBoundaryReconstruction) {
    const stripeChannelRepair = repairPreserveStripeChannels(
      data,
      finalBackgroundMask,
      width,
      height,
    );
    finalBackgroundMask = stripeChannelRepair.mask;
    try {
      finalBackgroundMask = await applyPreserveHybridExteriorEvidence(
        data,
        finalBackgroundMask,
        width,
        height,
        background,
        imageSource,
      );
    } catch (error) {
      console.warn(
        'Preserve hybrid exterior cleanup was not usable; keeping the source-supported Preserve mask.',
        error,
      );
    }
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
  if (!dataUrl.startsWith('data:image/png'))
    throw new Error('Strict white-background removal returned an invalid image.');
  return dataUrl;
}

async function runRoutedRemoval(imageSource: string): Promise<RoutedBackgroundRemovalResult> {
  try {
    const imageData = await loadImageData(imageSource);
    const analysis = analyzeEdgeBackground(imageData);
    if (analysis.eligible) {
      return {
        // Preserve Texture owns garment membership. IMG.LY may only corroborate
        // removal of ambiguous, exterior-connected shadow/halo pixels.
        dataUrl: await strictWhiteBackgroundRemoval(imageData, analysis.color, imageSource, false),
        method: 'strict-white',
      };
    }
  } catch (error) {
    console.warn(
      'Strict white-background removal was not usable; falling back to the standard remover.',
      error,
    );
  }

  return runImglyRemoval(imageSource);
}

async function runImglyRemoval(imageSource: string): Promise<RoutedBackgroundRemovalResult> {
  const dataUrl = await removeImageBackground(imageSource);
  try {
    return { dataUrl: await repairLightKnitInteriorAlpha(imageSource, dataUrl), method: 'imgly' };
  } catch (error) {
    console.warn(
      'Interior alpha repair was not usable; keeping the original IMG.LY result.',
      error,
    );
    return { dataUrl, method: 'imgly' };
  }
}

export function removeImageBackgroundForItem(
  imageSource: string,
  isWhite: boolean,
): Promise<RoutedBackgroundRemovalResult> {
  if (cachedRemoval && cachedSource === imageSource && cachedWhiteEligibility === isWhite)
    return cachedRemoval;
  cachedSource = imageSource;
  cachedWhiteEligibility = isWhite;
  cachedRemoval = runRoutedRemoval(imageSource).catch((error) => {
    if (cachedSource === imageSource && cachedWhiteEligibility === isWhite) cachedRemoval = null;
    throw error;
  });
  return cachedRemoval;
}

export function removeImageBackgroundByMode(
  imageSource: string,
  mode: BackgroundRemovalMode = 'standard',
): Promise<RoutedBackgroundRemovalResult> {
  if (mode === 'preserve_texture') {
    return removeImageBackgroundForItem(imageSource, false);
  }

  return runImglyRemoval(imageSource);
}
