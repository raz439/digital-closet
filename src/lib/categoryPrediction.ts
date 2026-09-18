import { CATEGORY_OPTIONS, normalizeCategory, type Category } from './supabase';

const CATEGORY_PREDICTION_ENDPOINT = '/api/category-prediction';
const CATEGORY_PREDICTION_TIMEOUT_MS = 7_000;
const VALID_CATEGORIES: ReadonlySet<Category> = new Set(CATEGORY_OPTIONS);

interface CategoryPredictionApiResponse {
  category: unknown;
  confidence: unknown;
  error?: unknown;
}

export interface CategoryPrediction {
  category: Category;
  confidence: number;
}

export async function predictCategory(imageDataUrl: string): Promise<CategoryPrediction | null> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), CATEGORY_PREDICTION_TIMEOUT_MS);

  try {
    const response = await fetch(CATEGORY_PREDICTION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl }),
      signal: controller.signal,
    });

    const payload = await response.json() as CategoryPredictionApiResponse;

    if (!response.ok || typeof payload.category !== 'string') return null;

    const category = normalizeCategory(payload.category);
    if (!VALID_CATEGORIES.has(category)) return null;

    if (
      typeof payload.confidence !== 'number' ||
      !Number.isFinite(payload.confidence) ||
      payload.confidence < 0 ||
      payload.confidence > 1
    ) return null;

    return { category, confidence: payload.confidence };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
