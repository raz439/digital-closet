import { COLOR_OPTIONS } from './wardrobe';

const COLOR_PREDICTION_ENDPOINT = '/api/color-prediction';
const COLOR_PREDICTION_TIMEOUT_MS = 45_000;

const COLOR_VALUE_BY_LABEL = new Map<string, string>(
  COLOR_OPTIONS.map(({ label, value }) => [label, value]),
);

interface ColorPredictionApiResponse {
  colors?: unknown;
  error?: unknown;
}

export interface ColorPrediction {
  /** Canonical lowercase values used by the existing Color field. */
  colors: string[];
  /** Official display labels returned by the canonical Python pipeline. */
  labels: string[];
}

export async function predictColors(imageDataUrl: string): Promise<ColorPrediction> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), COLOR_PREDICTION_TIMEOUT_MS);

  try {
    const response = await fetch(COLOR_PREDICTION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl }),
      signal: controller.signal,
    });
    const payload = (await response.json()) as ColorPredictionApiResponse;
    if (!response.ok) {
      throw new Error(
        typeof payload.error === 'string' ? payload.error : 'Color prediction failed.',
      );
    }
    if (!Array.isArray(payload.colors)) {
      throw new Error('Color prediction returned an invalid response.');
    }

    const labels = payload.colors.filter(
      (color): color is string => typeof color === 'string' && COLOR_VALUE_BY_LABEL.has(color),
    );
    const colors = labels.map((label) => COLOR_VALUE_BY_LABEL.get(label)!);
    if (colors.length === 0) {
      throw new Error('Color prediction returned no supported website colors.');
    }
    return { colors: Array.from(new Set(colors)), labels: Array.from(new Set(labels)) };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
