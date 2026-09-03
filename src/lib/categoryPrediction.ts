import { normalizeCategory, type Category } from './supabase';

const CATEGORY_PREDICTION_ENDPOINT = '/api/category-prediction';
const VALID_CATEGORIES: ReadonlySet<Category> = new Set([
  'tops',
  'bottoms',
  'dresses',
  'knitwear',
  'jackets-coats',
  'shoes',
  'bags',
  'accessories',
]);

interface CategoryPredictionApiResponse {
  category: unknown;
  confidence: unknown;
  error?: unknown;
}

export interface CategoryPrediction {
  category: Category;
  confidence: number;
}

export async function predictCategory(imageDataUrl: string): Promise<CategoryPrediction> {
  let response: Response;
  try {
    response = await fetch(CATEGORY_PREDICTION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl }),
    });
  } catch {
    throw new Error('The local category prediction service is unavailable.');
  }

  let payload: CategoryPredictionApiResponse;
  try {
    payload = await response.json() as CategoryPredictionApiResponse;
  } catch {
    throw new Error('The category prediction service returned an invalid response.');
  }

  if (!response.ok) {
    const message = typeof payload.error === 'string'
      ? payload.error
      : 'The category prediction service could not analyze this image.';
    throw new Error(message);
  }

  if (typeof payload.category !== 'string') {
    throw new Error('The category prediction response did not include a valid category.');
  }

  const category = normalizeCategory(payload.category);
  if (!VALID_CATEGORIES.has(category)) {
    throw new Error(`The category prediction service returned an unknown category: ${payload.category}`);
  }

  if (
    typeof payload.confidence !== 'number' ||
    !Number.isFinite(payload.confidence) ||
    payload.confidence < 0 ||
    payload.confidence > 1
  ) {
    throw new Error('The category prediction response included an invalid confidence value.');
  }

  return { category, confidence: payload.confidence };
}
