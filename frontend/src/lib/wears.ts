import type { Wears } from './api';
import { getCategoryLabel, getTypeOptions, type Category } from './wardrobe';

// What each choice in "Which clothes do you wear?" hides or renames. This changes only
// what the site shows: the saved values, the taxonomy and the AI stay the same.
const HIDDEN_TYPES: Record<Wears, readonly string[]> = {
  womens: ['Tie / Bow Tie'],
  mens: [
    'Dress',
    'Skirt',
    'Strapless',
    'Bodysuit',
    'Heels',
    'Ballet Flats',
    'Clutch',
    'Hair Accessories',
  ],
  both: [],
};
const MENS_CATEGORY_LABELS: Record<string, string> = { dresses: 'Overalls' };
const MENS_TYPE_LABELS: Record<string, string> = {
  Jumpsuit: 'Overall',
  'Handbag / Shoulder Bag': 'Shoulder / Crossbody Bag',
};

/** The types to offer. `keep` lists types already in use, which are never hidden. */
export function typesFor(
  wears: Wears | null,
  category: Category | '',
  keep: readonly (string | undefined)[] = [],
): string[] {
  const hidden = wears ? HIDDEN_TYPES[wears] : [];
  return getTypeOptions(category).filter((type) => !hidden.includes(type) || keep.includes(type));
}

export function categoryLabelFor(wears: Wears | null, category: string): string {
  return (wears === 'mens' && MENS_CATEGORY_LABELS[category]) || getCategoryLabel(category);
}

export function typeLabelFor(wears: Wears | null, type: string): string {
  return (wears === 'mens' && MENS_TYPE_LABELS[type]) || type;
}
