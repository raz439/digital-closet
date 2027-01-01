// What the Stylist page suggests. Until the AI chat of Semester B, it answers a message by
// looking for words it knows (a plan, the weather, a style) and scoring looks by them.

import { generateOutfits } from './outfitRecommendations';
import type { RecommendationContext, RecommendedOutfit } from './outfitRecommendations';
import { matchesAny, parseRecommendationContext } from './recommendationContextParser';
import { getItemsFromRecommendation } from './recommendationDisplay';
import { lookKey } from './rejectedLooksApi';
import type { ClothingItem } from './wardrobe';

/** Looks on the screen, and the ones that can take the place of a rejected look. */
export interface LookSet {
  shown: RecommendedOutfit[];
  spare: RecommendedOutfit[];
}

export interface Exchange extends LookSet {
  request: string;
  reply: string;
  context: RecommendationContext;
}

const POOL_SIZE = 40;
const LOOKS_PER_REPLY = 4;

const WARMER = ['warmer', 'too cold', 'not warm enough', 'יותר חם', 'חם יותר', 'קר מדי'];
const LIGHTER = ['cooler', 'lighter', 'too warm', 'too hot', 'יותר קליל', 'קליל יותר', 'חם מדי'];
const DRESSIER = ['dressier', 'dressy', 'more formal', 'fancier', 'יותר חגיגי', 'חגיגי'];
const MORE_CASUAL = ['more casual', 'less formal', 'less dressy', 'יותר יומיומי'];
const OTHERS = [
  'other',
  'others',
  'another',
  'different',
  'something else',
  'more looks',
  'more ideas',
  'אחר',
  'אחרים',
  'אחרות',
  'עוד',
];

export const outfitKey = (outfit: RecommendedOutfit): string =>
  lookKey(getItemsFromRecommendation(outfit).map((item) => item.id));

/** The look with the closet's current pieces, or null when one of them is gone. */
export function withCurrentPieces(
  outfit: RecommendedOutfit,
  itemsById: Map<string, ClothingItem>,
): RecommendedOutfit | null {
  if (!getItemsFromRecommendation(outfit).every((item) => itemsById.has(item.id))) return null;
  const current = (item?: ClothingItem) => item && itemsById.get(item.id);
  return {
    ...outfit,
    top: current(outfit.top),
    bottom: current(outfit.bottom),
    dress: current(outfit.dress),
    shoes: itemsById.get(outfit.shoes.id)!,
    bag: current(outfit.bag),
    jacket: current(outfit.jacket),
    knitwearLayer: current(outfit.knitwearLayer),
    accessories: outfit.accessories.map((item) => itemsById.get(item.id)!),
  };
}

/** Ideas without a request. `start` moves through the pool, so each visit shows others. */
export function suggestIdeas(
  items: ClothingItem[],
  rejected: Set<string>,
  today: RecommendationContext,
  count: number,
  start: number,
): LookSet {
  const pool = generateOutfits(items, POOL_SIZE, today).filter(
    (outfit) => !rejected.has(outfitKey(outfit)),
  );
  const offset = pool.length > count ? start % pool.length : 0;
  const ordered = [...pool.slice(offset), ...pool.slice(0, offset)];
  return { shown: ordered.slice(0, count), spare: ordered.slice(count) };
}

/** The next looks of the set; the ones shown now come back after all the others. */
export function showOthers<T extends LookSet>(set: T): T {
  const all = [...set.spare, ...set.shown];
  const count = set.shown.length;
  return { ...set, shown: all.slice(0, count), spare: all.slice(count) };
}

/** Put the next look in the place of a rejected one. */
export function replaceLook<T extends LookSet>(set: T, key: string, rejected: Set<string>): T {
  const index = set.shown.findIndex((outfit) => outfitKey(outfit) === key);
  if (index < 0) return set;
  const spare = set.spare.filter((outfit) => !rejected.has(outfitKey(outfit)));
  const shown = [...set.shown];
  shown.splice(index, 1, ...spare.splice(0, 1));
  return { ...set, shown, spare };
}

const hasWeather = (context: RecommendationContext) =>
  context.temperatureC !== undefined || Boolean(context.weatherIntent || context.season);

/** What a message asks for, on top of what the conversation already asked for. */
export function readRequest(
  request: string,
  previous: RecommendationContext = {},
): { context: RecommendationContext; understood: boolean } {
  const text = request.toLocaleLowerCase();
  const asked = parseRecommendationContext(request);
  if (matchesAny(text, WARMER)) {
    asked.weatherIntent = 'cold';
  } else if (matchesAny(text, LIGHTER)) {
    asked.weatherIntent = 'warm';
  }
  if (matchesAny(text, DRESSIER)) {
    asked.desiredStyles = ['elegant', 'classic'];
  } else if (matchesAny(text, MORE_CASUAL)) {
    asked.desiredStyles = ['casual'];
    // "More casual" is about the style; the plan stays.
    if (previous.occasion) delete asked.occasion;
  }
  // A new plan starts over; anything else adds to the plan they talked about.
  const kept = asked.occasion && previous.occasion !== asked.occasion ? {} : { ...previous };
  if (hasWeather(asked)) {
    delete kept.temperatureC;
    delete kept.weatherIntent;
    delete kept.season;
  }
  return { context: { ...kept, ...asked }, understood: Object.keys(asked).length > 0 };
}

/** The request in the words the answer repeats, so the user sees what was understood. */
function describe(context: RecommendationContext): string {
  const weather =
    context.temperatureC !== undefined
      ? `${context.temperatureC}°`
      : context.weatherIntent
        ? { rainy: 'rain', hot: 'hot weather', warm: 'warm weather', cold: 'cold weather' }[
            context.weatherIntent
          ]
        : context.season;
  return [context.occasion, weather, ...(context.desiredStyles ?? [])]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(', ');
}

export function answerRequest(
  request: string,
  conversation: Exchange[],
  items: ClothingItem[],
  rejected: Set<string>,
  today: RecommendationContext,
): Exchange {
  const previous = conversation[conversation.length - 1]?.context;
  const { context, understood } = readRequest(request, previous);
  // Today's weather counts unless the user said otherwise, or is going away.
  const useToday = !hasWeather(context) && context.occasion !== 'beach';
  const seen = new Set(conversation.flatMap((exchange) => exchange.shown.map(outfitKey)));
  const pool = generateOutfits(items, POOL_SIZE + seen.size, {
    ...(useToday ? today : {}),
    ...context,
  }).filter((outfit) => !rejected.has(outfitKey(outfit)));
  const fresh = pool.filter((outfit) => !seen.has(outfitKey(outfit)));

  const about = describe(context);
  let reply: string;
  if (!pool.length) {
    reply =
      'I could not make a full look for this. Try another plan, or add more pieces to your closet.';
  } else if (!fresh.length) {
    reply = 'You have seen every look I can make for this. Try another plan or style.';
  } else if (understood) {
    reply = `Here are looks for: ${about}.`;
  } else if (matchesAny(request.toLocaleLowerCase(), OTHERS)) {
    reply = about ? `Here are other looks for: ${about}.` : 'Here are other looks.';
  } else {
    reply =
      'I do not understand that yet. I know plans, weather and styles, such as "dinner, cold, casual". Meanwhile, here are more looks.';
  }
  return {
    request,
    reply,
    context,
    shown: fresh.slice(0, LOOKS_PER_REPLY),
    spare: fresh.slice(LOOKS_PER_REPLY),
  };
}
