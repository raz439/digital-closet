// The taste quiz: its questions, its look pictures and its answers in the backend
// (/taste-quiz). The answers are for the recommendation system.

import { apiRequest, type Wears } from './api';

export type ColorPreference =
  'all_color' | 'mostly_color' | 'both' | 'mostly_neutral' | 'all_neutral';

export interface TasteAnswers {
  color_preference: ColorPreference | null;
  liked_looks: string[];
}

/** The points on the color line, in order. */
export const COLOR_POINTS: { value: ColorPreference; name: string; meaning: string }[] = [
  { value: 'all_color', name: 'All color', meaning: 'Bold, colorful looks, almost every time' },
  {
    value: 'mostly_color',
    name: 'Mostly color',
    meaning: 'Colorful looks, with a few neutral pieces',
  },
  { value: 'both', name: 'Both', meaning: 'Some days colorful, some days neutral' },
  {
    value: 'mostly_neutral',
    name: 'Mostly neutral',
    meaning: 'Neutral looks, with a small touch of color',
  },
  {
    value: 'all_neutral',
    name: 'Only neutral',
    meaning: 'Black, white, beige, gray and brown only',
  },
];

// One page per season, with one look of every style. The user is not told the seasons or
// the styles. A style never has the same place on two pages, also when a user who wears
// both sees all six.
const SEASONS = ['summer', 'midseason', 'winter'];
const PAGES = {
  womens: [
    'goth streetwear y2k athleisure clean-girl vintage old-money boho grunge minimalist hipster coquette',
    'vintage clean-girl hipster grunge old-money athleisure goth minimalist coquette boho streetwear y2k',
    'minimalist grunge athleisure boho goth y2k hipster streetwear old-money coquette clean-girl vintage',
  ],
  mens: [
    'streetwear outdoor minimalist goth vintage old-money grunge hipster surfer athleisure',
    'hipster old-money vintage minimalist streetwear grunge athleisure outdoor goth surfer',
    'athleisure surfer grunge old-money hipster goth minimalist vintage outdoor streetwear',
  ],
};

/**
 * The pages of looks to show, each a list of names like "womens-old-money-winter". Someone
 * who wears both, or has not chosen yet, gets the women's and men's pages taking turns.
 */
export function lookPagesFor(wears: Wears | null): string[][] {
  const groups = wears === 'womens' || wears === 'mens' ? [wears] : (['womens', 'mens'] as const);
  return SEASONS.flatMap((season, page) =>
    groups.map((group) =>
      PAGES[group][page].split(' ').map((style) => `${group}-${style}-${season}`),
    ),
  );
}

const PICTURES = import.meta.glob<string>('../assets/taste-quiz/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export function lookPicture(look: string): string {
  return PICTURES[`../assets/taste-quiz/${look}.webp`];
}

export function fetchTasteAnswers(): Promise<TasteAnswers> {
  return apiRequest<TasteAnswers>('/taste-quiz/');
}

export async function saveTasteAnswers(answers: TasteAnswers): Promise<void> {
  await apiRequest('/taste-quiz/', { method: 'PUT', json: answers });
}
