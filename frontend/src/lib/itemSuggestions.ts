// AI suggestions for a new piece: the backend asks the vision model for the
// category and that category's details. Nothing is saved until the user approves.

import { apiRequest } from './api';
import { normalizeAITags, type AITags } from './wardrobe';

interface ServerSuggestions {
  name: string;
  category: string;
  type: string | null;
  colors: string[];
  styles: string[];
  seasons: string[];
  details: Record<string, string>;
}

export interface ItemSuggestions {
  name: string;
  tags: AITags;
}

export async function suggestItem(imageDataUrl: string): Promise<ItemSuggestions> {
  const file = await (await fetch(imageDataUrl)).blob();
  const answer = await apiRequest<ServerSuggestions>('/item-suggestions/', { file });
  const { details } = answer;
  return {
    name: answer.name,
    tags: normalizeAITags({
      category: answer.category,
      subCategory: answer.type ?? '',
      colors: answer.colors,
      pattern: details.pattern ?? '',
      fit: details.fit ?? '',
      sleeveLength: details.sleeve_length ?? '',
      itemLength: details.item_length ?? '',
      style: answer.styles[0] ?? '',
      season: answer.seasons[0] ?? '',
      rise: details.rise,
      heelHeight: details.heel_height,
      bootLength: details.boot_length,
      bagSize: details.bag_size,
    }),
  };
}
