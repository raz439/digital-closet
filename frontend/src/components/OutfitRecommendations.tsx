import { useEffect, useState } from 'react';
import { Check, Loader2, Pencil, RefreshCw, Save, Sparkles, X } from 'lucide-react';
import { ClothingItem, getLocalItems, normalizeCategory } from '../lib/supabase';
import { createRecommendationTemplateLayouts } from '../lib/outfitLayout';
import type { OutfitCanvasLayout } from '../lib/outfitLayout';
import {
  generateOutfits,
  RecommendedOutfit,
  RecommendationContext,
} from '../lib/outfitRecommendations';
import { parseRecommendationContext } from '../lib/recommendationContextParser';
import { LookbookComposition } from './LookbookComposition';
import type { LookbookCompositionPiece } from './LookbookComposition';
import { hasWhiteColor } from '../lib/lookImageRendering';
import { getVisibleImageBounds } from '../lib/imageStorage';
import { createRecommendationCoreLayouts } from '../lib/recommendationLayout';
import type { RecommendationLayoutItem } from '../lib/recommendationLayout';

interface OutfitRecommendationsProps {
  onSaveOutfit?: (
    items: ClothingItem[],
    name: string,
    layouts: Record<string, OutfitCanvasLayout>,
  ) => Promise<void>;
  onEditOutfit?: (items: ClothingItem[], layouts: Record<string, OutfitCanvasLayout>) => void;
}

let generalIdeasRotation = 0;

export const getRecommendationLayoutItems = (
  outfit: RecommendedOutfit,
): RecommendationLayoutItem[] => {
  const entries: RecommendationLayoutItem[] = [];
  if (outfit.top) entries.push({ item: outfit.top, role: 'core-top' });
  if (outfit.bottom) entries.push({ item: outfit.bottom, role: 'core-bottom' });
  if (outfit.dress) entries.push({ item: outfit.dress, role: 'core-one-piece' });
  if (outfit.shoes) entries.push({ item: outfit.shoes, role: 'shoes' });
  if (outfit.bag) entries.push({ item: outfit.bag, role: 'bag' });
  if (outfit.jacket) entries.push({ item: outfit.jacket, role: 'layer' });
  if (outfit.knitwearLayer) entries.push({ item: outfit.knitwearLayer, role: 'layer' });
  outfit.accessories.forEach((item) => entries.push({ item, role: 'accessory' }));
  return entries;
};

export const getItemsFromRecommendation = (outfit: RecommendedOutfit): ClothingItem[] =>
  getRecommendationLayoutItems(outfit).map(({ item }) => item);

export const getRecommendationPieces = async (
  outfit: RecommendedOutfit,
): Promise<LookbookCompositionPiece[]> => {
  const layoutItems = getRecommendationLayoutItems(outfit);
  const items = layoutItems.map(({ item }) => item);
  const bounds = Object.fromEntries(
    await Promise.all(
      items.map(
        async (item) =>
          [
            item.id,
            await getVisibleImageBounds(
              item.high_quality_cutout_url || item.image_url,
              item.high_quality_cutout_url ? item.image_url : '',
            ),
          ] as const,
      ),
    ),
  );
  const templateLayouts = createRecommendationTemplateLayouts(items, bounds);
  const coreLayouts = createRecommendationCoreLayouts(layoutItems, bounds);
  const layouts = { ...templateLayouts, ...coreLayouts };
  return items.map((item) => ({
    id: item.id,
    imageRef: item.high_quality_cutout_url || item.image_url,
    fallbackImageRef: item.high_quality_cutout_url ? item.image_url : undefined,
    category: normalizeCategory(item.category),
    alt: item.name,
    isWhite: hasWhiteColor(item.colors, item.color),
    layout: layouts[item.id],
  }));
};
export const layoutsFromPieces = (pieces: LookbookCompositionPiece[]) =>
  Object.fromEntries(pieces.map((piece) => [piece.id, piece.layout as OutfitCanvasLayout]));

export function getLookLabel(outfit: RecommendedOutfit, context?: RecommendationContext): string {
  const contextOccasion = context?.occasion?.trim();
  const contextSeason = context?.season && context.season !== 'all year' ? context.season : '';
  if (contextOccasion || contextSeason || context?.weatherIntent) {
    const occasionTitles: Record<string, string> = {
      university: 'University Day',
      work: 'Workday',
      'going out': 'Evening Out',
      date: 'Dinner Date',
      dinner: 'Dinner Look',
      event: 'Event Look',
      beach: 'Beach Vacation Look',
      errands: 'Casual City Day',
      casual: 'Casual Day',
    };
    const weatherPrefix =
      context?.weatherIntent === 'rainy'
        ? 'Rainy'
        : context?.weatherIntent === 'warm' || context?.weatherIntent === 'hot'
          ? 'Warm'
          : context?.weatherIntent === 'cold'
            ? 'Cold-Weather'
            : '';
    const protectedProfile = ['beach', 'university', 'work', 'date', 'dinner'].includes(
      contextOccasion || '',
    );
    if (protectedProfile && !outfit.occasionProfileSatisfied) {
      if (context?.temperatureC !== undefined && context.temperatureC >= 28)
        return 'Light Summer Look';
      if (context?.weatherIntent === 'warm' || context?.weatherIntent === 'hot')
        return 'Casual Warm Day';
      return 'Closet Edit';
    }
    const base = contextOccasion
      ? (occasionTitles[contextOccasion] ?? `${contextOccasion} Look`)
      : contextSeason
        ? `${contextSeason} Look`
        : 'Styled Look';
    const title = [weatherPrefix, base].filter(Boolean).join(' ');
    return title[0].toUpperCase() + title.slice(1);
  }
  const coreGarments = [outfit.top, outfit.bottom, outfit.dress].filter(Boolean) as ClothingItem[];
  const consensus = (values: string[]) => {
    if (!values.length) return undefined;
    const counts = values.reduce<Record<string, number>>(
      (result, value) => ({ ...result, [value]: (result[value] ?? 0) + 1 }),
      {},
    );
    const [winner, count] = Object.entries(counts).sort((left, right) => right[1] - left[1])[0];
    return coreGarments.length === 1 || count > coreGarments.length / 2 ? winner : undefined;
  };
  const style = consensus(
    coreGarments.flatMap((item) =>
      Array.isArray(item.style) ? item.style : item.style ? [item.style] : [],
    ),
  );
  const season = consensus(
    coreGarments.flatMap((item) =>
      (Array.isArray(item.season) ? item.season : item.season ? [item.season] : []).filter(
        (value) => value !== 'all year',
      ),
    ),
  );
  const label = [style, season]
    .filter(Boolean)
    .map((part) => part![0].toUpperCase() + part!.slice(1))
    .join(' · ');
  return label || 'Closet Edit';
}

function RecommendationCard({
  outfit,
  index,
  context,
  saving,
  saved,
  onSave,
  onEdit,
  pieces,
  onPreview,
}: {
  outfit: RecommendedOutfit;
  index: number;
  context?: RecommendationContext;
  saving: boolean;
  saved: boolean;
  onSave: () => void;
  onEdit: () => void;
  pieces: LookbookCompositionPiece[];
  onPreview: () => void;
}) {
  return (
    <article className="group min-w-0">
      <button
        type="button"
        onClick={onPreview}
        aria-label={`Preview ${getLookLabel(outfit, context)}`}
        className="relative block aspect-[3/4] w-full overflow-hidden border border-stone-100 bg-stone-50/40 text-left shadow-[0_18px_45px_rgba(87,83,78,0.035)] transition-all duration-300 group-hover:border-stone-200 group-hover:shadow-[0_22px_55px_rgba(87,83,78,0.065)]"
      >
        <LookbookComposition pieces={pieces} />
      </button>
      <div className="px-1 pt-4">
        <p className="text-[12px] font-light tracking-[0.07em] text-stone-700">
          {getLookLabel(outfit, context)}
        </p>
        <div className="mt-4 flex items-center gap-4 border-t border-stone-100 pt-3">
          <button
            type="button"
            onClick={onSave}
            disabled={saving || saved}
            className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-stone-600 transition-colors hover:text-stone-900 disabled:text-stone-300"
          >
            {saving ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : saved ? (
              <Check className="h-3 w-3" />
            ) : (
              <Save className="h-3 w-3" />
            )}
            {saving ? 'Saving' : saved ? 'Saved' : 'Save Look'}
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-800"
          >
            <Pencil className="h-3 w-3" />
            Edit
          </button>
        </div>
        <span className="sr-only">Recommendation {index + 1}</span>
      </div>
    </article>
  );
}

function RecommendationCardWithLayout({
  outfit,
  index,
  context,
  saving,
  saved,
  onSave,
  onEdit,
  onPreview,
}: {
  outfit: RecommendedOutfit;
  index: number;
  context?: RecommendationContext;
  saving: boolean;
  saved: boolean;
  onSave: (pieces: LookbookCompositionPiece[]) => void;
  onEdit: (pieces: LookbookCompositionPiece[]) => void;
  onPreview: (pieces: LookbookCompositionPiece[]) => void;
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

  if (!pieces) {
    return (
      <article className="min-w-0">
        <div className="flex aspect-[3/4] w-full items-center justify-center border border-stone-100 bg-stone-50/40">
          <Loader2 className="h-4 w-4 animate-spin text-stone-300" />
        </div>
        <div className="px-1 pt-4">
          <p className="text-[12px] font-light tracking-[0.07em] text-stone-700">
            {getLookLabel(outfit, context)}
          </p>
        </div>
      </article>
    );
  }

  return (
    <RecommendationCard
      outfit={outfit}
      index={index}
      context={context}
      saving={saving}
      saved={saved}
      pieces={pieces}
      onSave={() => onSave(pieces)}
      onEdit={() => onEdit(pieces)}
      onPreview={() => onPreview(pieces)}
    />
  );
}

export function OutfitRecommendations({ onSaveOutfit, onEditOutfit }: OutfitRecommendationsProps) {
  const [generalPool, setGeneralPool] = useState<RecommendedOutfit[]>([]);
  const [generalOffset, setGeneralOffset] = useState(0);
  const [contextualIdeas, setContextualIdeas] = useState<RecommendedOutfit[] | null>(null);
  const [submittedContext, setSubmittedContext] = useState<RecommendationContext | null>(null);
  const [request, setRequest] = useState('');
  const [requestHint, setRequestHint] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Set<string>>(new Set());
  const [saveError, setSaveError] = useState('');
  const [preview, setPreview] = useState<{
    outfit: RecommendedOutfit;
    pieces: LookbookCompositionPiece[];
    context?: RecommendationContext;
    key: string;
    index: number;
  } | null>(null);

  useEffect(() => {
    if (!preview) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreview(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [preview]);

  useEffect(() => {
    const pool = generateOutfits(getLocalItems(), 18);
    const offset = pool.length ? generalIdeasRotation % pool.length : 0;
    setGeneralPool(pool);
    setGeneralOffset(offset);
    if (pool.length > 6) generalIdeasRotation = (offset + 6) % pool.length;
  }, []);

  const findLooks = () => {
    if (!request.trim()) {
      setRequestHint('Tell us a little about the plan, weather, or mood.');
      return;
    }
    const context = parseRecommendationContext(request);
    setRequestHint('');
    setSubmittedContext(context);
    setContextualIdeas(generateOutfits(getLocalItems(), 6, context));
  };

  const refreshGeneralIdeas = () => {
    if (generalPool.length <= 6) return;
    setGeneralOffset((current) => {
      const next = (current + 6) % generalPool.length;
      generalIdeasRotation = (next + 6) % generalPool.length;
      return next;
    });
  };

  const generalIdeas =
    generalPool.length <= 6
      ? generalPool
      : Array.from(
          { length: Math.min(6, generalPool.length) },
          (_, index) => generalPool[(generalOffset + index) % generalPool.length],
        );

  const saveLook = async (
    outfit: RecommendedOutfit,
    key: string,
    index: number,
    pieces: LookbookCompositionPiece[],
    context?: RecommendationContext,
  ) => {
    if (!onSaveOutfit) return;
    setSavingKey(key);
    setSaveError('');
    try {
      await onSaveOutfit(
        getItemsFromRecommendation(outfit),
        getLookLabel(outfit, context) || `Look ${index + 1}`,
        layoutsFromPieces(pieces),
      );
      setSavedKeys((current) => new Set(current).add(key));
    } catch (error) {
      console.error('Error saving recommended look:', error);
      setSaveError('This look could not be saved. Please try again.');
    } finally {
      setSavingKey(null);
    }
  };

  const renderIdeas = (
    ideas: RecommendedOutfit[],
    prefix: string,
    context?: RecommendationContext,
  ) => {
    if (!ideas.length) {
      const hasShoes = getLocalItems().some((item) => normalizeCategory(item.category) === 'shoes');
      return (
        <div className="border border-stone-100 bg-stone-50/40 px-6 py-12 text-center">
          <p className="text-[12px] font-light tracking-[0.06em] text-stone-600">
            No complete looks found yet.
          </p>
          <p className="mx-auto mt-2 max-w-sm text-[10px] leading-relaxed text-stone-400">
            {hasShoes
              ? 'Try a different occasion or add a few more pieces to your closet.'
              : 'Add a pair of shoes and a few more pieces to complete your first look.'}
          </p>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {ideas.map((outfit, index) => {
          const key = `${prefix}-${getItemsFromRecommendation(outfit)
            .map((item) => item.id)
            .join('-')}`;
          return (
            <RecommendationCardWithLayout
              key={key}
              outfit={outfit}
              index={index}
              context={context}
              saving={savingKey === key}
              saved={savedKeys.has(key)}
              onPreview={(pieces) => setPreview({ outfit, pieces, context, key, index })}
              onSave={(pieces) => void saveLook(outfit, key, index, pieces, context)}
              onEdit={(pieces) =>
                onEditOutfit?.(getItemsFromRecommendation(outfit), layoutsFromPieces(pieces))
              }
            />
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-16 pb-12">
      <section className="rounded-sm bg-[#F3EFE8] px-6 py-9 sm:px-10 sm:py-11">
        <div className="max-w-3xl">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-stone-500" strokeWidth={1.4} />
            <h2 className="text-[18px] font-light tracking-[0.08em] text-stone-800 sm:text-[21px]">
              What are you dressing for?
            </h2>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-stone-500">
            Tell us the plan, weather, and mood. We'll style pieces from your closet.
          </p>
          <textarea
            value={request}
            onChange={(event) => {
              setRequest(event.target.value);
              if (requestHint) setRequestHint('');
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') findLooks();
            }}
            rows={3}
            dir="auto"
            placeholder="e.g. Dinner outside, 22°, casual but cute"
            className="mt-7 w-full resize-none border border-stone-200/80 bg-white/80 px-5 py-4 text-[15px] leading-relaxed text-stone-700 shadow-sm outline-none placeholder:text-stone-300 focus:border-stone-400"
          />
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className={`text-[10px] ${requestHint ? 'text-amber-700' : 'text-stone-400'}`}>
              {requestHint ||
                'Try “Rainy university day” or “Beach vacation, very hot and relaxed.”'}
            </p>
            <button
              type="button"
              onClick={findLooks}
              className="self-end bg-stone-800 px-7 py-3 text-[10px] uppercase tracking-[0.17em] text-white transition-colors hover:bg-stone-700"
            >
              Find Looks
            </button>
          </div>
        </div>
        {contextualIdeas && (
          <div className="mt-12 border-t border-stone-300/60 pt-10">
            <h3 className="mb-8 text-[13px] font-light uppercase tracking-[0.18em] text-stone-700">
              Looks for you
            </h3>
            {renderIdeas(contextualIdeas, 'contextual', submittedContext ?? undefined)}
          </div>
        )}
        {saveError && <p className="mt-5 text-[10px] text-rose-500">{saveError}</p>}
      </section>

      <section className="border-t border-stone-100 pt-12">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <h2 className="text-[13px] font-light uppercase tracking-[0.2em] text-stone-700">
              Ideas for You
            </h2>
            <p className="mt-2 text-[10px] text-stone-400">
              A little inspiration from pieces you already own.
            </p>
          </div>
          <button
            type="button"
            onClick={refreshGeneralIdeas}
            title="Refresh ideas"
            aria-label="Refresh ideas"
            disabled={generalPool.length <= 6}
            className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.13em] text-stone-400 transition-colors hover:text-stone-700 disabled:opacity-30"
          >
            <RefreshCw className="h-3 w-3" strokeWidth={1.5} />
            Refresh Ideas
          </button>
        </div>
        {renderIdeas(generalIdeas, 'general')}
      </section>
      {preview && (
        <div
          className="fixed inset-0 z-[190] flex items-center justify-center bg-stone-900/40 p-4 backdrop-blur-sm sm:p-8"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreview(null);
          }}
        >
          <div className="relative flex max-h-full w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl md:flex-row">
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label="Close look preview"
              className="absolute right-4 top-4 z-[100] flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white/90 text-stone-500 shadow-sm"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <div className="relative mx-auto aspect-[3/4] min-h-0 w-full max-w-[620px] flex-1 overflow-hidden bg-stone-50/40 md:h-[min(82vh,820px)] md:w-auto">
              <LookbookComposition pieces={preview.pieces} />
            </div>
            <div className="flex w-full flex-col justify-end border-t border-stone-100 p-7 md:w-64 md:border-l md:border-t-0 md:p-8">
              <h2 className="text-lg font-light tracking-[0.08em] text-stone-700">
                {getLookLabel(preview.outfit, preview.context)}
              </h2>
              <div className="mt-8 flex flex-col gap-3">
                <button
                  type="button"
                  disabled={savingKey === preview.key || savedKeys.has(preview.key)}
                  onClick={() =>
                    void saveLook(
                      preview.outfit,
                      preview.key,
                      preview.index,
                      preview.pieces,
                      preview.context,
                    )
                  }
                  className="flex items-center justify-center gap-2 bg-stone-800 px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-white disabled:bg-stone-300"
                >
                  {savingKey === preview.key ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : savedKeys.has(preview.key) ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {savingKey === preview.key
                    ? 'Saving'
                    : savedKeys.has(preview.key)
                      ? 'Saved'
                      : 'Save Look'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    onEditOutfit?.(
                      getItemsFromRecommendation(preview.outfit),
                      layoutsFromPieces(preview.pieces),
                    );
                  }}
                  className="flex items-center justify-center gap-2 border border-stone-200 px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-stone-600"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
