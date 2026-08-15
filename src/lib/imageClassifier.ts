import type { AITags } from './supabase';

type RGB = {
  r: number;
  g: number;
  b: number;
};

type HSL = {
  h: number;
  s: number;
  l: number;
};

type PaletteColor = RGB & {
  name: string;
};

type ColorScore = {
  name: string;
  score: number;
};

export interface LocalClassificationOptions {
  maxColors?: number;
}

export interface LocalClassificationResult extends AITags {
  confidence: 'local-suggestion';
  itemLength: string;
}

const DEFAULT_TAGS = {
  category: '',
  subCategory: '',
  pattern: '',
  fit: '',
  sleeveLength: '',
  itemLength: '',
  style: '',
  season: '',
};

const MAX_ANALYSIS_SIZE = 180;
const DEFAULT_MAX_COLORS = 3;

const PALETTE: PaletteColor[] = [
  { name: 'black', r: 24, g: 24, b: 27 },
  { name: 'white', r: 246, g: 246, b: 244 },
  { name: 'cream', r: 238, g: 229, b: 206 },
  { name: 'beige', r: 199, g: 176, b: 139 },
  { name: 'brown', r: 104, g: 70, b: 45 },
  { name: 'blue', r: 45, g: 97, b: 170 },
  { name: 'green', r: 62, g: 126, b: 87 },
  { name: 'pink', r: 220, g: 126, b: 164 },
  { name: 'red', r: 178, g: 48, b: 54 },
  { name: 'yellow', r: 228, g: 199, b: 65 },
  { name: 'gold', r: 184, g: 139, b: 48 },
  { name: 'gray', r: 137, g: 137, b: 132 },
  { name: 'nude', r: 209, g: 167, b: 142 },
  { name: 'silver', r: 190, g: 190, b: 186 },
];

export async function classifyClothingImage(
  imageSource: string,
  options: LocalClassificationOptions = {}
): Promise<LocalClassificationResult> {
  const colors = await detectDominantColors(imageSource, options.maxColors ?? DEFAULT_MAX_COLORS);

  return {
    ...DEFAULT_TAGS,
    colors: colors.length > 0 ? colors : ['neutral'],
    confidence: 'local-suggestion',
  };
}

export const analyzeClothingImage = classifyClothingImage;

export async function detectDominantColors(
  imageSource: string,
  maxColors = DEFAULT_MAX_COLORS
): Promise<string[]> {
  const { data, width, height } = await getImagePixels(imageSource);
  const backgroundColor = estimateBackgroundColor(data, width, height);
  const scores = scorePaletteColors(data, width, height, backgroundColor);

  return scores
    .filter((score) => score.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, maxColors))
    .map((score) => score.name);
}

async function getImagePixels(imageSource: string): Promise<ImageData> {
  const image = await loadBrowserImage(imageSource);
  const scale = Math.min(1, MAX_ANALYSIS_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not analyze image colors.');
  }

  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(image, 0, 0, width, height);

  return ctx.getImageData(0, 0, width, height);
}

function loadBrowserImage(imageSource: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load image for local color analysis.'));
    image.src = imageSource;
  });
}

function estimateBackgroundColor(data: Uint8ClampedArray, width: number, height: number): RGB {
  const samples: RGB[] = [];
  const inset = Math.max(1, Math.floor(Math.min(width, height) * 0.08));
  const points = [
    [inset, inset],
    [width - inset - 1, inset],
    [inset, height - inset - 1],
    [width - inset - 1, height - inset - 1],
    [Math.floor(width / 2), inset],
    [Math.floor(width / 2), height - inset - 1],
  ];

  for (const [x, y] of points) {
    samples.push(getPixel(data, width, clamp(x, 0, width - 1), clamp(y, 0, height - 1)));
  }

  return {
    r: median(samples.map((sample) => sample.r)),
    g: median(samples.map((sample) => sample.g)),
    b: median(samples.map((sample) => sample.b)),
  };
}

function scorePaletteColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  backgroundColor: RGB
): ColorScore[] {
  const scores = new Map<string, number>();
  const centerX = width / 2;
  const centerY = height / 2;
  const maxDistanceFromCenter = Math.sqrt(centerX * centerX + centerY * centerY);

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const index = (y * width + x) * 4;
      const alpha = data[index + 3];
      if (alpha < 32) continue;

      const color = { r: data[index], g: data[index + 1], b: data[index + 2] };
      const hsl = rgbToHsl(color);
      const backgroundDistance = colorDistance(color, backgroundColor);
      const edgeWeight = getEdgeWeight(x, y, width, height);

      if (edgeWeight < 0.35 && backgroundDistance < 42) continue;
      if (hsl.l > 0.97 && backgroundDistance < 55) continue;

      const centerDistance = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2);
      const centerWeight = 1.2 - centerDistance / maxDistanceFromCenter;
      const saturationWeight = hsl.s < 0.12 ? 0.72 : 1 + Math.min(hsl.s, 0.8) * 0.35;
      const weight = Math.max(0.3, centerWeight) * edgeWeight * saturationWeight * (alpha / 255);
      const paletteMatch = findNearestPaletteColor(color, hsl);

      scores.set(paletteMatch, (scores.get(paletteMatch) ?? 0) + weight);
    }
  }

  return PALETTE.map((color) => ({
    name: color.name,
    score: scores.get(color.name) ?? 0,
  })).filter((score) => shouldKeepColor(score, scores));
}

function findNearestPaletteColor(color: RGB, hsl: HSL): string {
  if (hsl.l < 0.13) return 'black';
  if (hsl.s < 0.08) {
    if (hsl.l > 0.9) return 'white';
    if (hsl.l > 0.72) return 'silver';
    return 'gray';
  }
  if (hsl.h >= 36 && hsl.h <= 55 && hsl.s > 0.32 && hsl.l > 0.45) return 'gold';
  if (hsl.h >= 28 && hsl.h <= 60 && hsl.l > 0.72 && hsl.s < 0.45) return 'cream';
  if (hsl.h >= 20 && hsl.h <= 48 && hsl.l > 0.48 && hsl.s < 0.5) return 'beige';

  return PALETTE.reduce(
    (best, paletteColor) => {
      const score = perceptualDistance(color, paletteColor);
      return score < best.score ? { name: paletteColor.name, score } : best;
    },
    { name: PALETTE[0].name, score: Number.POSITIVE_INFINITY }
  ).name;
}

function shouldKeepColor(score: ColorScore, scores: Map<string, number>): boolean {
  const strongestScore = Math.max(...Array.from(scores.values()), 0);
  if (strongestScore === 0) return false;
  if (score.name === 'white' || score.name === 'black') {
    return score.score >= strongestScore * 0.18;
  }
  return score.score >= strongestScore * 0.12;
}

function getEdgeWeight(x: number, y: number, width: number, height: number): number {
  const marginX = width * 0.12;
  const marginY = height * 0.12;
  const xWeight = Math.min(1, Math.min(x, width - x) / marginX);
  const yWeight = Math.min(1, Math.min(y, height - y) / marginY);

  return 0.25 + Math.min(xWeight, yWeight) * 0.75;
}

function getPixel(data: Uint8ClampedArray, width: number, x: number, y: number): RGB {
  const index = (y * width + x) * 4;
  return { r: data[index], g: data[index + 1], b: data[index + 2] };
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: lightness };
  }

  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;

  switch (max) {
    case red:
      hue = (green - blue) / delta + (green < blue ? 6 : 0);
      break;
    case green:
      hue = (blue - red) / delta + 2;
      break;
    default:
      hue = (red - green) / delta + 4;
      break;
  }

  return { h: hue * 60, s: saturation, l: lightness };
}

function perceptualDistance(first: RGB, second: RGB): number {
  const redMean = (first.r + second.r) / 2;
  const red = first.r - second.r;
  const green = first.g - second.g;
  const blue = first.b - second.b;

  return Math.sqrt(
    (2 + redMean / 256) * red * red +
    4 * green * green +
    (2 + (255 - redMean) / 256) * blue * blue
  );
}

function colorDistance(first: RGB, second: RGB): number {
  return Math.sqrt(
    (first.r - second.r) ** 2 +
    (first.g - second.g) ** 2 +
    (first.b - second.b) ** 2
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
