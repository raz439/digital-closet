import { Category, Style, Season, COLOR_OPTIONS, STYLE_OPTIONS } from './wardrobe';
import { typesFor } from './wears';

export interface Filters {
  category: Category | 'all';
  type: string;
  color: string;
  style: Style | 'all';
  season: Season | 'all';
  search: string;
}

export type SortOrder = 'newest' | 'oldest' | 'name';

export const DEFAULT_FILTERS: Filters = {
  category: 'all',
  type: '',
  color: '',
  style: 'all',
  season: 'all',
  search: '',
};

export const CATEGORY_FILTERS: { value: Category | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'tops', label: 'Tops' },
  { value: 'bottoms', label: 'Bottoms' },
  { value: 'dresses', label: 'Dresses & Jumpsuits' },
  { value: 'knitwear', label: 'Knitwear & Sweatshirts' },
  { value: 'jackets-coats', label: 'Jackets & Coats' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'bags', label: 'Bags' },
  { value: 'accessories', label: 'Accessories' },
];

export const COLOR_FILTERS = [{ value: '', label: 'All', hex: '' }, ...COLOR_OPTIONS];

export const STYLE_FILTERS: { value: Style | 'all'; label: string }[] = [
  { value: 'all', label: 'Any Style' },
  ...STYLE_OPTIONS.map((style) => ({
    value: style,
    label: style.replace(/\b\w/g, (letter) => letter.toUpperCase()),
  })),
];

export const SEASON_FILTERS: { value: Season | 'all'; label: string }[] = [
  { value: 'all', label: 'Any Season' },
  { value: 'spring', label: 'Spring' },
  { value: 'summer', label: 'Summer' },
  { value: 'fall', label: 'Fall' },
  { value: 'winter', label: 'Winter' },
  { value: 'all year', label: 'All Year' },
];

export const SORT_ORDERS: { value: SortOrder; label: string }[] = [
  { value: 'newest', label: 'Newest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'name', label: 'Name A–Z' },
];

type Wears = Parameters<typeof typesFor>[0];

/** The types to offer for the chosen category. */
export function typeFilters(
  wears: Wears,
  category: Category | 'all',
  ownedTypes: (string | undefined)[],
): string[] {
  return category === 'all' ? [] : typesFor(wears, category, ownedTypes);
}

/** Changes the category, and drops a type that the new category does not have. */
export function withCategory(
  filters: Filters,
  category: Category | 'all',
  wears: Wears,
  ownedTypes: (string | undefined)[],
): Filters {
  const type = typeFilters(wears, category, ownedTypes).includes(filters.type) ? filters.type : '';
  return { ...filters, category, type };
}
