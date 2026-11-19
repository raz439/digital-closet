import { CATEGORY_OPTIONS, normalizeCategory, type Category } from './supabase';

const CATEGORY_PREDICTION_ENDPOINT = '/api/category-prediction';
// The TensorFlow model can need a noticeably longer first inference on a
// CPU-only local machine even though it is already loaded by the backend.
const CATEGORY_PREDICTION_TIMEOUT_MS = 90_000;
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

    const payload = (await response.json()) as CategoryPredictionApiResponse;
    if (import.meta.env.DEV) {
      console.debug('[Category Prediction] HTTP response received', {
        status: response.status,
        payload,
      });
    }

    if (!response.ok || typeof payload.category !== 'string') {
      if (import.meta.env.DEV) {
        console.warn('[Category Prediction] response rejected before mapping', {
          responseOk: response.ok,
          rawCategory: payload.category,
        });
      }
      return null;
    }

    const category = normalizeCategory(payload.category);
    if (!VALID_CATEGORIES.has(category)) {
      if (import.meta.env.DEV) {
        console.warn('[Category Prediction] mapped category is not supported', {
          rawCategory: payload.category,
          normalizedCategory: category,
        });
      }
      return null;
    }

    if (
      typeof payload.confidence !== 'number' ||
      !Number.isFinite(payload.confidence) ||
      payload.confidence < 0 ||
      payload.confidence > 1
    ) {
      if (import.meta.env.DEV) {
        console.warn('[Category Prediction] confidence is invalid', payload.confidence);
      }
      return null;
    }

    if (import.meta.env.DEV) {
      console.debug('[Category Prediction] category accepted', {
        rawCategory: payload.category,
        normalizedCategory: category,
        confidence: payload.confidence,
      });
    }

    return { category, confidence: payload.confidence };
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(
        '[Category Prediction] request failed; continuing without a category suggestion.',
        error,
      );
    }
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}
