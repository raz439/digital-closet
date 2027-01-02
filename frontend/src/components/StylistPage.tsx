import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowUp, Heart, Loader2, Pencil, X } from 'lucide-react';
import { LookbookComposition } from './LookbookComposition';
import type { LookbookCompositionPiece } from './LookbookComposition';
import type { OutfitCanvasLayout } from '../lib/outfitLayout';
import type { RecommendationContext, RecommendedOutfit } from '../lib/outfitRecommendations';
import {
  getItemsFromRecommendation,
  getLookLabel,
  getRecommendationPieces,
  layoutsFromPieces,
} from '../lib/recommendationDisplay';
import {
  fetchRejectedLookKeys,
  lookKey,
  rejectLook,
  type RejectionReason,
} from '../lib/rejectedLooksApi';
import {
  answerRequest,
  type Exchange,
  type LookSet,
  outfitKey,
  replaceLook,
  showOthers,
  suggestIdeas,
  withCurrentPieces,
} from '../lib/stylist';
import { normalizeCategory, type ClothingItem, type Outfit } from '../lib/wardrobe';
import { fetchCurrentWeather, refreshWeatherLocation } from '../lib/weather';
import { getWeatherOutfitContext } from '../lib/weatherOutfitContext';

const IDEAS = 8;
/** Ideas do not wait longer than this for the weather. */
const WEATHER_WAIT_MS = 3000;

const REASONS: { value: RejectionReason; label: string }[] = [
  { value: 'colors', label: 'The colors' },
  { value: 'combination', label: 'The combination' },
  { value: 'piece', label: 'One of the pieces' },
  { value: 'style', label: 'Not my style' },
];

type Layouts = Record<string, OutfitCanvasLayout>;
type SaveLook = (items: ClothingItem[], name: string, layouts: Layouts) => Promise<void>;

interface StylistPageProps {
  /** The pieces to suggest; archived ones are left out. */
  items: ClothingItem[];
  loading: boolean;
  outfits: Outfit[];
  /** Kept by the app, so the conversation is still here after a visit to another page. */
  conversation: Exchange[];
  onConversationChange: (change: (current: Exchange[]) => Exchange[]) => void;
  onSaveLook: SaveLook;
  onDeleteLook: (id: string) => Promise<void>;
  onEditLook: (items: ClothingItem[], layouts: Layouts) => void;
}

interface Today {
  context: RecommendationContext;
  temperature?: number;
}

// Moves on with every visit, so the ideas are not always the same.
let ideasStart = 0;

/** Today's weather, or null while it loads. Without it, ideas fit any day. */
function useToday(): Today | null {
  const [today, setToday] = useState<Today | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const settle = (next: Today) => setToday((current) => current ?? next);
    const timer = window.setTimeout(() => settle({ context: {} }), WEATHER_WAIT_MS);
    refreshWeatherLocation(controller.signal)
      .then((location) => fetchCurrentWeather(location, controller.signal))
      .then((weather) =>
        settle({
          context: getWeatherOutfitContext(weather).recommendationContext,
          temperature: Math.round(weather.temperature),
        }),
      )
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('Weather is unavailable for outfit ideas:', error);
        settle({ context: {} });
      });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);
  return today;
}

function LookCard({
  outfit,
  name,
  saved,
  onToggleSaved,
  onReject,
  onEdit,
}: {
  outfit: RecommendedOutfit;
  name: string;
  saved: boolean;
  onToggleSaved: (pieces: LookbookCompositionPiece[]) => Promise<void>;
  onReject: (reason: RejectionReason | null) => void;
  onEdit: (pieces: LookbookCompositionPiece[]) => void;
}) {
  const [pieces, setPieces] = useState<LookbookCompositionPiece[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void getRecommendationPieces(outfit).then((next) => {
      if (active) setPieces(next);
    });
    return () => {
      active = false;
    };
  }, [outfit]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  const toggleSaved = async () => {
    if (!pieces || saving) return;
    setSaving(true);
    await onToggleSaved(pieces);
    setSaving(false);
  };

  return (
    <article aria-label={name} className="min-w-0">
      <div className="relative aspect-[3/4] overflow-hidden border border-stone-100 bg-stone-50/40">
        {pieces ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`Open ${name}`}
            className="absolute inset-0"
          >
            <LookbookComposition pieces={pieces} />
          </button>
        ) : (
          <Loader2 className="absolute inset-0 m-auto h-4 w-4 animate-spin text-stone-300" />
        )}
        {asking && (
          <div
            role="group"
            aria-label="What is off?"
            className="absolute inset-0 z-10 flex flex-col justify-center gap-1 overflow-y-auto bg-white/95 p-1.5 text-[13px] sm:gap-1.5 sm:p-3.5"
          >
            <p className="mb-0.5 text-center font-medium text-stone-800">What is off?</p>
            {REASONS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => onReject(value)}
                className="min-h-[34px] border border-stone-300 bg-white px-1 text-stone-600 transition-colors hover:border-stone-700 sm:min-h-[40px]"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onReject(null)}
              className="min-h-[34px] text-stone-600 underline underline-offset-4"
            >
              Skip
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-1 pt-1">
        <p className="min-w-0 text-[13px] leading-tight text-stone-700">{name}</p>
        <div className="flex flex-none">
          <button
            type="button"
            disabled={!pieces || saving}
            onClick={() => void toggleSaved()}
            aria-pressed={saved}
            aria-label="Save to My Looks"
            title={saved ? 'Saved in My Looks' : 'Save to My Looks'}
            className="flex h-10 w-9 items-center justify-center text-stone-600 transition-colors hover:text-stone-900"
          >
            {saving ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={1.5} />
            ) : (
              <Heart
                className={`h-[18px] w-[18px] ${saved ? 'fill-stone-800 text-stone-800' : ''}`}
                strokeWidth={1.5}
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => setAsking((current) => !current)}
            aria-expanded={asking}
            aria-label="Not for me"
            title="Not for me"
            className="flex h-10 w-9 items-center justify-center text-stone-600 transition-colors hover:text-stone-900"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {open && pieces && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={name}
          className="fixed inset-0 z-[190] flex items-center justify-center bg-stone-900/40 p-4 backdrop-blur-sm sm:p-8"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="relative flex max-h-full w-full max-w-4xl flex-col overflow-y-auto bg-white shadow-2xl md:w-auto md:flex-row">
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="absolute right-3 top-3 z-[100] flex h-10 w-10 items-center justify-center bg-white/90 text-stone-500 hover:text-stone-800"
            >
              <X className="h-5 w-5" strokeWidth={1.5} />
            </button>
            <div className="relative mx-auto aspect-[3/4] w-[min(100%,45dvh)] flex-none overflow-hidden bg-stone-50/40 md:w-[min(100vw-21rem,61dvh,615px)]">
              <LookbookComposition pieces={pieces} />
            </div>
            <div className="flex w-full flex-col border-t border-stone-100 p-5 text-[14px] text-stone-600 md:w-72 md:flex-none md:border-l md:border-t-0 md:px-7 md:pb-7 md:pt-16">
              <h2 className="text-[26px] font-normal leading-tight text-stone-800">{name}</h2>
              <ul className="mb-6 mt-3">
                {pieces.map((piece) => (
                  <li key={piece.id} className="border-b border-stone-100 py-2">
                    {piece.alt}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={saving}
                onClick={() => void toggleSaved()}
                className="mb-2 flex h-11 items-center justify-center gap-2 bg-stone-800 text-white transition-colors hover:bg-stone-700"
              >
                {saved ? 'Saved in My Looks' : saving ? 'Saving' : 'Save to My Looks'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onEdit(pieces);
                }}
                className="flex h-11 items-center justify-center gap-2 border border-stone-300 transition-colors hover:border-stone-600"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} /> Change pieces
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

function Request({ text }: { text: string }) {
  return (
    <p
      dir="auto"
      className="ml-auto w-fit max-w-[80%] break-words bg-[#F3EFE8] px-4 py-2.5 text-stone-800"
    >
      {text}
    </p>
  );
}

function RequestForm({
  placeholder,
  onSend,
}: {
  placeholder: string;
  onSend: (t: string) => void;
}) {
  const [text, setText] = useState('');
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    onSend(text.trim());
    setText('');
  };
  return (
    <form
      onSubmit={send}
      className="flex border border-stone-300 bg-white focus-within:border-stone-700"
    >
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        dir="auto"
        maxLength={500}
        aria-label="Message to the stylist"
        placeholder={placeholder}
        className="h-14 min-w-0 flex-1 bg-transparent px-4 text-[16px] text-stone-800 outline-none placeholder:text-stone-500"
      />
      <button
        type="submit"
        aria-label="Send"
        className="m-1.5 flex h-11 w-11 flex-none items-center justify-center bg-stone-800 text-white transition-colors hover:bg-stone-700"
      >
        <ArrowUp className="h-5 w-5" strokeWidth={1.5} />
      </button>
    </form>
  );
}

export function StylistPage({
  items,
  loading,
  outfits,
  conversation,
  onConversationChange,
  onSaveLook,
  onDeleteLook,
  onEditLook,
}: StylistPageProps) {
  const today = useToday();
  const [rejected, setRejected] = useState<Set<string> | null>(null);
  const [ideas, setIdeas] = useState<(LookSet & { from: ClothingItem[] }) | null>(null);
  /** A message that is still being answered. */
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const lastRequest = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    fetchRejectedLookKeys()
      .catch((error: unknown) => {
        console.error('Error loading rejected looks:', error);
        return new Set<string>();
      })
      .then((keys) => {
        if (active) setRejected(keys);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (loading || !today || !rejected) return;
    // Ideas stay as they are when the closet reloads; only an empty list tries again.
    if (ideas && (ideas.shown.length > 0 || ideas.from === items)) return;
    // A big closet takes a few seconds, so the page is drawn first.
    const timer = window.setTimeout(() => {
      setIdeas({ ...suggestIdeas(items, rejected, today.context, IDEAS, ideasStart), from: items });
      ideasStart += IDEAS;
    }, 50);
    return () => window.clearTimeout(timer);
  }, [ideas, items, loading, rejected, today]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Show the new message at the top first; the answer then comes under it.
  useEffect(() => {
    if (pending === null) return;
    lastRequest.current?.scrollIntoView({ block: 'start' });
    if (loading || !today || !rejected) return;
    const timer = window.setTimeout(() => {
      onConversationChange((current) => [
        ...current,
        answerRequest(pending, current, items, rejected, today.context),
      ]);
      setPending(null);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [items, loading, onConversationChange, pending, rejected, today]);

  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const savedLooks = useMemo(
    () =>
      new Map(
        outfits.map((outfit) => [
          lookKey((outfit.outfit_items ?? []).map((piece) => piece.clothing_item_id)),
          outfit.id,
        ]),
      ),
    [outfits],
  );

  const toggleSaved = async (
    outfit: RecommendedOutfit,
    name: string,
    pieces: LookbookCompositionPiece[],
  ) => {
    const savedId = savedLooks.get(outfitKey(outfit));
    if (savedId) {
      if (window.confirm('Remove this look from My Looks?')) await onDeleteLook(savedId);
      return;
    }
    try {
      await onSaveLook(getItemsFromRecommendation(outfit), name, layoutsFromPieces(pieces));
      setNotice('Saved to My Looks');
    } catch (error) {
      console.error('Error saving suggested look:', error);
      setNotice('This look could not be saved. Please try again.');
    }
  };

  const reject = (
    outfit: RecommendedOutfit,
    reason: RejectionReason | null,
    request: string | null,
  ) => {
    const key = outfitKey(outfit);
    const next = new Set(rejected).add(key);
    setRejected(next);
    setIdeas((current) => current && replaceLook(current, key, next));
    onConversationChange((current) => current.map((exchange) => replaceLook(exchange, key, next)));
    const itemIds = getItemsFromRecommendation(outfit).map((item) => item.id);
    rejectLook(itemIds, reason, request)
      .then(() => setNotice('Thanks, noted'))
      .catch((error: unknown) => {
        console.error('Error saving a rejected look:', error);
        setNotice('Your answer could not be saved.');
      });
  };

  const looks = (set: LookSet, exchange?: Exchange) => (
    <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 md:grid-cols-4">
      {set.shown.map((original) => {
        const outfit = withCurrentPieces(original, itemsById);
        if (!outfit) return null;
        const key = outfitKey(outfit);
        const name = getLookLabel(
          outfit,
          exchange?.context.occasion ? { occasion: exchange.context.occasion } : undefined,
        );
        return (
          <MemoLook
            key={key}
            original={original}
            itemsById={itemsById}
            name={name}
            saved={savedLooks.has(key)}
            onToggleSaved={(pieces) => toggleSaved(outfit, name, pieces)}
            onReject={(reason) => reject(outfit, reason, exchange?.request ?? null)}
            onEdit={(pieces) =>
              onEditLook(getItemsFromRecommendation(outfit), layoutsFromPieces(pieces))
            }
          />
        );
      })}
    </div>
  );

  const hasShoes = items.some((item) => normalizeCategory(item.category) === 'shoes');

  return (
    <div className="text-[14px] leading-relaxed text-stone-600">
      {conversation.length > 0 || pending !== null ? (
        <div className="mx-auto -mb-24 max-w-[850px]">
          <button
            type="button"
            onClick={() => {
              setPending(null);
              onConversationChange(() => []);
            }}
            className="min-h-[40px] underline underline-offset-4 hover:text-stone-900"
          >
            Back to ideas
          </button>
          <div className="space-y-6 pb-8 pt-3">
            {conversation.map((exchange, index) => (
              <section
                key={index}
                className={`space-y-5 ${index === conversation.length - 1 && pending === null ? 'min-h-[calc(100dvh-12rem)]' : ''}`}
              >
                <Request text={exchange.request} />
                <p role={index === conversation.length - 1 ? 'status' : undefined}>
                  {exchange.reply}
                </p>
                {looks(exchange, exchange)}
              </section>
            ))}
            {pending !== null && (
              // Tall enough for the new message to reach the top of the screen.
              <section
                ref={lastRequest}
                className="min-h-[calc(100dvh-12rem)] scroll-mt-20 space-y-5"
              >
                <Request text={pending} />
                <p role="status" className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  Looking through your closet
                </p>
              </section>
            )}
          </div>
          <div className="sticky bottom-14 z-30 -mx-4 border-t border-stone-100 bg-white px-4 py-3 sm:bottom-0 sm:mx-0 sm:px-0 sm:pb-5">
            <RequestForm placeholder="Write a message" onSend={setPending} />
          </div>
        </div>
      ) : (
        <>
          <h1 className="text-[34px] font-normal leading-tight text-stone-800 sm:text-[40px]">
            What are you dressing for?
          </h1>
          <p className="mb-5 mt-1.5">
            Tell me the plan, the weather or the mood. I only use pieces from your closet.
          </p>
          <RequestForm placeholder="Dinner outside, casual but cute" onSend={setPending} />
          <div className="mb-4 mt-11 flex items-center justify-between gap-4">
            <h2 className="text-[28px] font-normal leading-tight text-stone-800">
              Ideas for today{today?.temperature !== undefined && `, ${today.temperature}°`}
            </h2>
            {ideas && ideas.spare.length > 0 && (
              <button
                type="button"
                onClick={() => setIdeas(showOthers(ideas))}
                className="min-h-[40px] flex-none underline underline-offset-4 hover:text-stone-900"
              >
                Show others
              </button>
            )}
          </div>
          {!ideas ? (
            <div role="status" aria-label="Loading ideas" className="flex h-64 items-center">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-stone-300" />
            </div>
          ) : ideas.shown.length > 0 ? (
            looks(ideas)
          ) : (
            <p className="border border-stone-100 bg-stone-50/40 px-6 py-12 text-center">
              {hasShoes
                ? 'Add a few more pieces to your closet to get your first ideas.'
                : 'Add a pair of shoes and a few more pieces to get your first ideas.'}
            </p>
          )}
        </>
      )}
      {notice && (
        <div
          role="status"
          className="fixed left-1/2 top-[70px] z-[200] w-max max-w-[90vw] -translate-x-1/2 bg-stone-800 px-4 py-2.5 text-white"
        >
          {notice}
        </div>
      )}
    </div>
  );
}

/** Keeps the look the same object until its pieces change, so it is laid out once. */
function MemoLook({
  original,
  itemsById,
  ...card
}: Omit<Parameters<typeof LookCard>[0], 'outfit'> & {
  original: RecommendedOutfit;
  itemsById: Map<string, ClothingItem>;
}) {
  const outfit = useMemo(() => withCurrentPieces(original, itemsById), [original, itemsById]);
  return outfit && <LookCard outfit={outfit} {...card} />;
}
