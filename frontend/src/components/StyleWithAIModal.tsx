import type { FormEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Loader2, Pencil, RefreshCw, Save, X } from 'lucide-react';
import { ClothingItem, normalizeCategory } from '../lib/wardrobe';
import type { OutfitCanvasLayout } from '../lib/outfitLayout';
import {
  anchoredOutfitCombinationKey,
  generateAnchoredOutfits,
} from '../lib/anchoredOutfitRecommendations';
import { fetchCurrentWeather, refreshWeatherLocation } from '../lib/weather';
import type { WeatherData } from '../lib/weather';
import { getWeatherOutfitContext, getWeatherSuggestionNote } from '../lib/weatherOutfitContext';
import type { WeatherOutfitContext } from '../lib/weatherOutfitContext';
import {
  occasionDisplayTitle,
  parseOccasionRecommendationContext,
} from '../lib/recommendationContextParser';
import type { RecommendedOutfit } from '../lib/outfitRecommendations';
import { hasWhiteColor, LookImage } from '../lib/lookImageRendering';
import { LookbookComposition } from './LookbookComposition';
import type { LookbookCompositionPiece } from './LookbookComposition';
import {
  getItemsFromRecommendation,
  getLookLabel,
  getRecommendationPieces,
  layoutsFromPieces,
} from '../lib/recommendationDisplay';
import { useWears } from '../lib/auth';
import { categoryLabelFor, typeLabelFor } from '../lib/wears';

interface StyleWithAIModalProps {
  anchorItem: ClothingItem;
  allItems: ClothingItem[];
  onClose: () => void;
  onEditLook: (items: ClothingItem[], layouts: Record<string, OutfitCanvasLayout>) => void;
  onSaveLook: (
    items: ClothingItem[],
    name: string,
    layouts: Record<string, OutfitCanvasLayout>,
  ) => Promise<void>;
}

const STYLE_CONTEXTS: Array<{ styles: string[]; title: string }> = [
  { styles: ['business', 'classic'], title: 'Office' },
  { styles: ['romantic', 'girly'], title: 'Date Night' },
  { styles: ['going out', 'elegant', 'edgy'], title: 'Dinner / Going Out' },
  { styles: ['sporty', 'streetwear', 'cozy'], title: 'Weekend' },
  { styles: ['casual', 'basic', 'minimal', 'beachy'], title: 'Casual Day' },
];

function itemStyles(item: ClothingItem): string[] {
  const values = Array.isArray(item.style) ? item.style : item.style ? [item.style] : [];
  return values.map((value) => value.trim().toLowerCase()).filter(Boolean);
}

function suggestionTitle(outfit: RecommendedOutfit): string {
  const styles = getItemsFromRecommendation(outfit).flatMap(itemStyles);
  const counts = styles.reduce<Record<string, number>>(
    (result, style) => ({ ...result, [style]: (result[style] ?? 0) + 1 }),
    {},
  );
  const matchingContext = STYLE_CONTEXTS.map((context) => ({
    ...context,
    count: context.styles.reduce((total, style) => total + (counts[style] ?? 0), 0),
  }))
    .sort((left, right) => right.count - left.count)
    .find((context) => context.count > 0);
  return matchingContext?.title ?? getLookLabel(outfit);
}

function suggestionDescription(
  outfit: RecommendedOutfit,
  anchorItem: ClothingItem,
  weatherContext?: WeatherOutfitContext,
): string {
  const weatherNote = getWeatherSuggestionNote(outfit, anchorItem, weatherContext);
  if (weatherNote) return weatherNote;
  if (outfit.reasons.length > 0) return outfit.reasons.slice(0, 2).join(' · ');
  const companions = getItemsFromRecommendation(outfit)
    .filter((item) => item.id !== anchorItem.id)
    .slice(0, 2)
    .map((item) => item.name);
  return companions.length > 0
    ? `Pairs ${anchorItem.name} with ${companions.join(' and ')} from your closet.`
    : `A closet look built around ${anchorItem.name}.`;
}

function AnchoredSuggestionCard({
  outfit,
  anchorItem,
  saving,
  saved,
  weatherContext,
  occasionTitle,
  onSave,
  onEdit,
}: {
  outfit: RecommendedOutfit;
  anchorItem: ClothingItem;
  saving: boolean;
  saved: boolean;
  weatherContext?: WeatherOutfitContext;
  occasionTitle?: string;
  onSave: (pieces: LookbookCompositionPiece[]) => void;
  onEdit: (pieces: LookbookCompositionPiece[]) => void;
}) {
  const [pieces, setPieces] = useState<LookbookCompositionPiece[] | null>(null);

  useEffect(() => {
    let active = true;
    void getRecommendationPieces(outfit).then((nextPieces) => {
      if (active) setPieces(nextPieces);
    });
    return () => {
      active = false;
    };
  }, [outfit]);

  const title = occasionTitle || suggestionTitle(outfit);
  return (
    <article className="min-w-0">
      <div className="relative aspect-[3/4] overflow-hidden border border-stone-100 bg-stone-50/50 shadow-[0_18px_45px_rgba(87,83,78,0.04)]">
        {pieces ? (
          <LookbookComposition pieces={pieces} />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-stone-300" strokeWidth={1.5} />
          </div>
        )}
      </div>
      <div className="px-1 pt-4">
        <h3 className="text-[13px] font-light tracking-[0.08em] text-stone-800">{title}</h3>
        <p className="mt-2 min-h-8 text-[10px] leading-relaxed text-stone-400">
          {suggestionDescription(outfit, anchorItem, weatherContext)}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-stone-100 pt-3">
          <button
            type="button"
            disabled={!pieces}
            onClick={() => pieces && onEdit(pieces)}
            className="flex items-center justify-center gap-1.5 border border-stone-200 px-3 py-2.5 text-[9px] uppercase tracking-[0.14em] text-stone-600 transition-colors hover:border-stone-400 hover:text-stone-900 disabled:text-stone-300"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.5} />
            Edit Look
          </button>
          <button
            type="button"
            disabled={!pieces || saving || saved}
            onClick={() => pieces && onSave(pieces)}
            className="flex items-center justify-center gap-1.5 bg-stone-800 px-3 py-2.5 text-[9px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 disabled:bg-stone-300"
          >
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : saved ? (
              <Check className="h-3 w-3" />
            ) : (
              <Save className="h-3 w-3" strokeWidth={1.5} />
            )}
            {saving ? 'Saving' : saved ? 'Saved' : 'Save Look'}
          </button>
        </div>
      </div>
    </article>
  );
}

export function StyleWithAIModal({
  anchorItem,
  allItems,
  onClose,
  onEditLook,
  onSaveLook,
}: StyleWithAIModalProps) {
  const wears = useWears();
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const weatherContext = useMemo(
    () => (weather ? getWeatherOutfitContext(weather) : undefined),
    [weather],
  );
  const [occasionInput, setOccasionInput] = useState('');
  const [occasion, setOccasion] = useState('');
  const occasionTitle = occasionDisplayTitle(occasion);
  const recommendationContext = useMemo(
    () => ({
      ...parseOccasionRecommendationContext(occasion),
      ...weatherContext?.recommendationContext,
    }),
    [occasion, weatherContext],
  );
  const [suggestions, setSuggestions] = useState<RecommendedOutfit[]>([]);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    void refreshWeatherLocation(controller.signal)
      .then((location) => {
        controller.signal.throwIfAborted();
        return fetchCurrentWeather(location, controller.signal);
      })
      .then(setWeather)
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        console.warn('Weather context is unavailable for outfit ideas:', error);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    setSuggestions((previous) =>
      generateAnchoredOutfits(
        allItems,
        anchorItem,
        4,
        recommendationContext,
        new Set(previous.map(anchoredOutfitCombinationKey)),
      ),
    );
  }, [allItems, anchorItem, recommendationContext]);

  const refreshIdeas = () => {
    const previousCombinations = new Set(suggestions.map(anchoredOutfitCombinationKey));
    setSuggestions(
      generateAnchoredOutfits(allItems, anchorItem, 4, recommendationContext, previousCombinations),
    );
  };

  const submitOccasion = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextOccasion = occasionInput.trim();
    if (nextOccasion === occasion) refreshIdeas();
    else setOccasion(nextOccasion);
  };

  const saveSuggestion = async (outfit: RecommendedOutfit, pieces: LookbookCompositionPiece[]) => {
    const items = getItemsFromRecommendation(outfit);
    const key = items.map((item) => item.id).join('-');
    setSavingKey(key);
    setSaveError('');
    try {
      await onSaveLook(items, suggestionTitle(outfit), layoutsFromPieces(pieces));
      setSavedKeys((current) => new Set(current).add(key));
    } catch (error) {
      console.error('Error saving anchored AI look:', error);
      setSaveError('This look could not be saved. Please try again.');
    } finally {
      setSavingKey(null);
    }
  };

  const anchorImage = anchorItem.high_quality_cutout_url || anchorItem.image_url;

  return (
    <div
      className="fixed inset-0 z-[320] flex items-center justify-center bg-stone-900/40 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="style-with-ai-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[94dvh] w-full max-w-6xl flex-col overflow-hidden bg-[#fffefa] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI outfit ideas"
          className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center border border-stone-200 bg-white/90 text-stone-500 transition-colors hover:text-stone-800"
        >
          <X className="h-4 w-4" strokeWidth={1.5} />
        </button>

        <div className="overflow-y-auto px-6 py-7 sm:px-9 sm:py-9">
          <header className="border-b border-stone-100 pb-7 pr-12">
            <p className="text-[9px] uppercase tracking-[0.2em] text-stone-400">
              Outfit ideas from your closet
            </p>
            <h2
              id="style-with-ai-title"
              className="mt-2 text-2xl font-light tracking-[0.07em] text-stone-800"
            >
              Style With AI
            </h2>
          </header>

          <section className="grid items-center gap-6 border-b border-stone-100 py-6 md:grid-cols-2 md:gap-10">
            <div className="flex min-w-0 items-center gap-5">
              <div className="flex h-24 w-20 shrink-0 items-center justify-center bg-stone-50">
                <LookImage
                  storedUrl={anchorImage}
                  fallbackStoredUrl={
                    anchorItem.high_quality_cutout_url ? anchorItem.image_url : undefined
                  }
                  isWhite={hasWhiteColor(anchorItem.colors, anchorItem.color)}
                  alt={anchorItem.name}
                  className="h-full w-full object-contain p-2"
                />
              </div>
              <div>
                <h3 className="font-serif text-[16px] font-light tracking-[0.05em] text-stone-800">
                  {anchorItem.name}
                </h3>
                <p className="mt-1 text-[10px] capitalize text-stone-400">
                  {typeLabelFor(wears, anchorItem.sub_category ?? '') ||
                    categoryLabelFor(wears, normalizeCategory(anchorItem.category))}
                </p>
                {weather && (
                  <p className="mt-4 text-[9px] tracking-[0.08em] text-stone-400">
                    {weather.location.name} &middot; {Math.round(weather.temperature)}&deg;C
                    &middot; {weather.condition}
                  </p>
                )}
              </div>
            </div>
            <form
              autoComplete="off"
              className="w-full min-w-0 md:ml-auto md:max-w-[360px]"
              onSubmit={submitOccasion}
            >
              <label
                htmlFor="style-ai-occasion"
                className="block text-[9px] uppercase tracking-[0.18em] text-stone-400"
              >
                What's the occasion?
              </label>
              <div className="relative mt-3">
                <input
                  id="style-ai-occasion"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={occasionInput}
                  onChange={(event) => setOccasionInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && event.nativeEvent.isComposing)
                      event.preventDefault();
                  }}
                  placeholder="Date night, work, brunch, vacation..."
                  aria-describedby="style-ai-occasion-hint"
                  className="w-full rounded-sm border border-stone-200 bg-white py-3 pl-3 pr-10 text-[12px] text-stone-700 outline-none placeholder:text-stone-400 focus:border-stone-500"
                />
                <button
                  type="submit"
                  aria-label="Update looks for occasion"
                  className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-stone-400 transition-colors hover:bg-stone-50 hover:text-stone-700 focus-visible:outline focus-visible:outline-1 focus-visible:outline-stone-500"
                >
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
              <p id="style-ai-occasion-hint" className="mt-2 text-right text-[9px] text-stone-400">
                Press Enter to update looks
              </p>
            </form>
          </section>

          <section className="pt-7">
            <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end sm:gap-4">
              <div>
                <h3 className="text-[11px] uppercase tracking-[0.2em] text-stone-700">
                  Suggested Looks
                </h3>
                <p className="mt-2 text-[10px] text-stone-400">
                  Edit the composition or save it directly to My Looks.
                </p>
              </div>
              <div className="flex items-center gap-4">
                {suggestions.length > 0 && (
                  <span className="text-[9px] uppercase tracking-[0.14em] text-stone-300">
                    {suggestions.length} ideas
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => refreshIdeas()}
                  disabled={suggestions.length === 0}
                  className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
                  Refresh Ideas
                </button>
              </div>
            </div>

            {suggestions.length > 0 ? (
              <div className="grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                {suggestions.map((outfit) => {
                  const key = getItemsFromRecommendation(outfit)
                    .map((item) => item.id)
                    .join('-');
                  return (
                    <AnchoredSuggestionCard
                      key={key}
                      outfit={outfit}
                      anchorItem={anchorItem}
                      saving={savingKey === key}
                      saved={savedKeys.has(key)}
                      weatherContext={weatherContext}
                      occasionTitle={occasionTitle}
                      onEdit={(pieces) =>
                        onEditLook(getItemsFromRecommendation(outfit), layoutsFromPieces(pieces))
                      }
                      onSave={(pieces) => void saveSuggestion(outfit, pieces)}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="border border-stone-100 bg-white px-6 py-12 text-center">
                <p className="text-[12px] font-light tracking-[0.05em] text-stone-600">
                  No complete looks found yet.
                </p>
                <p className="mx-auto mt-2 max-w-sm text-[10px] leading-relaxed text-stone-400">
                  Add complementary pieces and shoes to create recommendations around this item.
                </p>
              </div>
            )}
            {saveError && <p className="mt-6 text-[10px] text-rose-500">{saveError}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
