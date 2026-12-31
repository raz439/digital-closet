import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Heart,
  Plus,
  Trash2,
  Layers,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Outfit,
  ClothingItem,
  OutfitItem,
  Season,
  normalizeCategory,
  Category,
} from '../lib/wardrobe';
import type { OutfitCanvasLayout } from '../lib/outfitLayout';
import { OutfitRecommendations } from './OutfitRecommendations';
import { MyStyleTab } from './MyStyleTab';
import { LookbookComposition } from './LookbookComposition';
import { hasWhiteColor } from '../lib/lookImageRendering';
import { SelectDropdown } from './SelectDropdown';
import {
  addCalendarEntry,
  type CalendarEntry,
  deleteCalendarEntry,
  fetchCalendar,
} from '../lib/outfitsApi';

interface OutfitsPageProps {
  /** Open on the My Style tab: at its top, or at the loved looks. */
  startAt?: 'style' | 'loved';
  onFindPieces: (file: File) => Promise<boolean>;
  onTodaySaved: () => void;
  outfits: Outfit[];
  allItems: ClothingItem[];
  /** The items that are not archived; only these are suggested. */
  activeItems: ClothingItem[];
  loading: boolean;
  onBuildOutfit: () => void;
  onDeleteOutfit: (id: string) => void;
  onEditOutfit: (outfit: Outfit) => void;
  onEditRecommendation?: (
    items: ClothingItem[],
    layouts: Record<string, OutfitCanvasLayout>,
  ) => void;
  onSaveOutfitFromItems?: (
    items: ClothingItem[],
    name: string,
    occasion: string,
    season: Season,
    layouts: Record<string, OutfitCanvasLayout>,
  ) => Promise<void>;
}

type OutfitView = 'saved' | 'recommendations' | 'calendar' | 'style';
type ResolvedLookPiece = {
  outfitItem: OutfitItem;
  imageUrl: string;
  fallbackImageUrl?: string;
  category: Category;
  alt: string;
  isWhite: boolean;
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error.';
}

const toLookbookPieces = (entries: ResolvedLookPiece[]) =>
  entries.map(({ outfitItem, imageUrl, fallbackImageUrl, category, alt, isWhite }) => ({
    id: outfitItem.id,
    imageRef: imageUrl,
    fallbackImageRef: fallbackImageUrl,
    category,
    alt,
    isWhite,
    layout: {
      ...(Number.isFinite(outfitItem.x) ? { x: outfitItem.x } : {}),
      ...(Number.isFinite(outfitItem.y) ? { y: outfitItem.y } : {}),
      ...(Number.isFinite(outfitItem.scale) ? { scale: outfitItem.scale } : {}),
      ...(Number.isFinite(outfitItem.rotation) ? { rotation: outfitItem.rotation } : {}),
      ...(Number.isFinite(outfitItem.zIndex) ? { zIndex: outfitItem.zIndex } : {}),
    },
  }));

export function OutfitsPage({
  startAt,
  onFindPieces,
  onTodaySaved,
  outfits,
  allItems,
  activeItems,
  loading,
  onBuildOutfit,
  onDeleteOutfit,
  onEditOutfit,
  onEditRecommendation,
  onSaveOutfitFromItems,
}: OutfitsPageProps) {
  const [view, setView] = useState<OutfitView>(startAt ? 'style' : 'saved');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [selectedOutfit, setSelectedOutfit] = useState<Outfit | null>(null);
  const today = new Date();
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [calendarEntries, setCalendarEntries] = useState<CalendarEntry[]>([]);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [schedulingOutfit, setSchedulingOutfit] = useState<Outfit | null>(null);
  const [scheduleMonth, setScheduleMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [pendingCalendarAdd, setPendingCalendarAdd] = useState<{
    dateKey: string;
    outfit: Outfit;
  } | null>(null);
  const [pendingCalendarRemoval, setPendingCalendarRemoval] = useState<{
    dateKey: string;
    outfit: Outfit;
  } | null>(null);
  const [showDayLookPicker, setShowDayLookPicker] = useState(false);
  useEffect(() => {
    let active = true;
    fetchCalendar()
      .then((entries) => {
        if (active) setCalendarEntries(entries);
      })
      .catch((error: unknown) => {
        console.error('Error loading look calendar:', error);
        if (active) setCalendarError(`Could not load your calendar: ${errorMessage(error)}`);
      });
    return () => {
      active = false;
    };
  }, []);

  // Look ids planned for each day, in the order they were added. A deleted
  // look leaves the calendar with it.
  const calendarAssignments = calendarEntries.reduce<Record<string, string[]>>(
    (assignments, entry) => {
      if (outfits.some((outfit) => outfit.id === entry.outfit_id)) {
        assignments[entry.day] = [...(assignments[entry.day] ?? []), entry.outfit_id];
      }
      return assignments;
    },
    {},
  );

  const planLook = async (dateKey: string, outfitId: string) => {
    try {
      const entry = await addCalendarEntry(outfitId, dateKey);
      setCalendarEntries((current) => [...current, entry]);
      setSelectedDateKey(dateKey);
      setSchedulingOutfit(null);
    } catch (error) {
      console.error('Error adding look to calendar:', error);
      window.alert(`Could not add this look to the calendar: ${errorMessage(error)}`);
    }
  };

  const addLookToDate = (dateKey: string, outfit: Outfit) => {
    const existingIds = calendarAssignments[dateKey] ?? [];
    if (existingIds.includes(outfit.id)) {
      setSchedulingOutfit(null);
      return;
    }
    if (existingIds.length > 0) {
      setPendingCalendarAdd({ dateKey, outfit });
      return;
    }
    void planLook(dateKey, outfit.id);
  };

  const appendLookToDate = (dateKey: string, outfitId: string) => {
    setPendingCalendarAdd(null);
    void planLook(dateKey, outfitId);
  };

  const removeLookFromDate = async (dateKey: string, outfitId: string) => {
    setPendingCalendarRemoval(null);
    const entry = calendarEntries.find(
      (candidate) => candidate.day === dateKey && candidate.outfit_id === outfitId,
    );
    if (!entry) return;
    try {
      await deleteCalendarEntry(entry.id);
      setCalendarEntries((current) => current.filter((candidate) => candidate.id !== entry.id));
    } catch (error) {
      console.error('Error removing look from calendar:', error);
      window.alert(`Could not remove this look from the calendar: ${errorMessage(error)}`);
    }
  };

  useEffect(() => {
    if (!selectedOutfit) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedOutfit(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedOutfit]);

  const getDisplayName = (outfit: Outfit): string => {
    const customName = outfit.name?.trim();
    if (customName) return customName;

    const chronologicalUnnamedOutfits = outfits
      .filter((candidate) => !candidate.name?.trim())
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    return `Look ${chronologicalUnnamedOutfits.findIndex((candidate) => candidate.id === outfit.id) + 1}`;
  };

  const getOutfitItems = (outfit: Outfit): ResolvedLookPiece[] =>
    [...(outfit.outfit_items ?? [])]
      .sort((a, b) => a.position - b.position)
      .flatMap((outfitItem) => {
        const item = allItems.find((candidate) => candidate.id === outfitItem.clothing_item_id);
        if (!item) return [];
        return [
          {
            outfitItem,
            imageUrl: item.high_quality_cutout_url || item.image_url,
            fallbackImageUrl: item.high_quality_cutout_url ? item.image_url : undefined,
            category: normalizeCategory(item.category),
            alt: item.name,
            isWhite: hasWhiteColor(item.colors, item.color),
          },
        ];
      });

  const selectedDateOutfits = selectedDateKey
    ? (calendarAssignments[selectedDateKey] ?? [])
        .map((id) => outfits.find((outfit) => outfit.id === id))
        .filter((outfit): outfit is Outfit => Boolean(outfit))
    : [];

  const handleSaveFromRecommendations = async (
    items: ClothingItem[],
    name: string,
    layouts: Record<string, OutfitCanvasLayout>,
  ) => {
    if (!onSaveOutfitFromItems) return;
    // Determine season from items
    const seasons = items.map((i) => {
      if (Array.isArray(i.season)) return i.season[0] || 'all year';
      return i.season || 'all year';
    });
    const season: Season = seasons.includes('all year')
      ? 'all year'
      : (seasons[0] as Season) || 'all year';
    await onSaveOutfitFromItems(items, name, 'casual', season, layouts);
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="animate-pulse">
            <div className="mb-4 aspect-[3/4] bg-stone-50" />
            <div className="mb-1.5 h-2.5 w-2/3 rounded bg-stone-50" />
            <div className="h-2 w-1/3 rounded bg-stone-50/50" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      {/* Tab switcher */}
      <div className="mb-8 flex overflow-x-auto border-b border-stone-100">
        <button
          onClick={() => setView('saved')}
          className={`flex items-center gap-1.5 whitespace-nowrap px-2.5 py-3 text-[10px] uppercase tracking-[0.1em] transition-colors sm:gap-2 sm:px-4 sm:tracking-[0.16em] ${
            view === 'saved'
              ? 'border-b-2 border-stone-700 text-stone-700'
              : 'text-stone-400 hover:text-stone-600'
          }`}
        >
          <Layers className="h-3 w-3 max-sm:hidden" strokeWidth={1.5} />
          My Looks
          <span className="ml-1 text-stone-300">{outfits.length}</span>
        </button>
        <button
          onClick={() => setView('recommendations')}
          className={`flex items-center gap-1.5 whitespace-nowrap px-2.5 py-3 text-[10px] uppercase tracking-[0.1em] transition-colors sm:gap-2 sm:px-4 sm:tracking-[0.16em] ${
            view === 'recommendations'
              ? 'border-b-2 border-stone-700 text-stone-700'
              : 'text-stone-400 hover:text-stone-600'
          }`}
        >
          <Sparkles className="h-3 w-3 max-sm:hidden" strokeWidth={1.5} />
          AI Ideas
        </button>
        <button
          onClick={() => setView('calendar')}
          className={`flex items-center gap-1.5 whitespace-nowrap px-2.5 py-3 text-[10px] uppercase tracking-[0.1em] transition-colors sm:gap-2 sm:px-4 sm:tracking-[0.16em] ${
            view === 'calendar'
              ? 'border-b-2 border-stone-700 text-stone-700'
              : 'text-stone-400 hover:text-stone-600'
          }`}
        >
          <CalendarDays className="h-3 w-3 max-sm:hidden" strokeWidth={1.5} />
          Calendar
        </button>
        <button
          onClick={() => setView('style')}
          className={`flex items-center gap-1.5 whitespace-nowrap px-2.5 py-3 text-[10px] uppercase tracking-[0.1em] transition-colors sm:gap-2 sm:px-4 sm:tracking-[0.16em] ${
            view === 'style'
              ? 'border-b-2 border-stone-700 text-stone-700'
              : 'text-stone-400 hover:text-stone-600'
          }`}
        >
          <Heart className="h-3 w-3 max-sm:hidden" strokeWidth={1.5} />
          My Style
        </button>
      </div>

      {/* Saved outfits view */}
      {view === 'saved' && (
        <>
          {outfits.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-32 text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-stone-50">
                <Layers className="h-6 w-6 text-stone-300" strokeWidth={1.2} />
              </div>
              <p className="mb-2 text-[13px] uppercase tracking-[0.18em] text-stone-500">
                Your lookbook is waiting
              </p>
              <p className="mb-8 max-w-[240px] text-[11px] leading-relaxed text-stone-400">
                Create your first look from pieces in your closet.
              </p>
              <button
                onClick={onBuildOutfit}
                className="flex items-center gap-2 border border-stone-200 px-5 py-2.5 text-[11px] uppercase tracking-[0.14em] text-stone-500 transition-colors duration-200 hover:border-stone-400 hover:text-stone-800"
              >
                <Plus className="h-3 w-3" strokeWidth={1.5} />
                Create a Look
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8 flex justify-end">
                <button
                  onClick={onBuildOutfit}
                  className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-stone-500 transition-colors duration-200 hover:text-stone-800"
                >
                  <Plus className="h-3 w-3" strokeWidth={1.5} />
                  New Look
                </button>
              </div>

              <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5">
                {outfits.map((outfit) => {
                  const entries = getOutfitItems(outfit);
                  const seasonLabel = Array.isArray(outfit.season)
                    ? outfit.season.join(' · ')
                    : outfit.season;
                  const displayName = getDisplayName(outfit);
                  return (
                    <div
                      key={outfit.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedOutfit(outfit)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedOutfit(outfit);
                        }
                      }}
                      className="group relative min-w-0 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-stone-400"
                    >
                      {/* Saved look composition */}
                      <div className="relative aspect-[3/4] overflow-hidden border border-stone-100 bg-stone-50/40 shadow-[0_18px_45px_rgba(87,83,78,0.035)] transition-all duration-300 group-hover:border-stone-200 group-hover:shadow-[0_22px_55px_rgba(87,83,78,0.065)]">
                        <LookbookComposition pieces={toLookbookPieces(entries)} mode="saved" />
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setPendingDeleteId(outfit.id);
                          }}
                          aria-label={`Delete ${displayName}`}
                          title="Delete look"
                          className="absolute right-3 top-3 z-[100] flex h-8 w-8 items-center justify-center rounded-full border border-stone-200/80 bg-white/90 text-stone-400 opacity-0 shadow-sm backdrop-blur-sm transition-all hover:border-rose-200 hover:text-rose-500 focus:opacity-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-stone-400 group-hover:opacity-100 touch:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </div>

                      {/* Info */}
                      <div className="px-1 pt-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="text-[14px] font-light tracking-[0.06em] text-stone-700">
                              {displayName}
                            </h3>
                            <div className="hidden">
                              <span className="text-[10px] capitalize text-stone-400">
                                {outfit.occasion}
                              </span>
                              <span className="text-[8px] text-stone-300">·</span>
                              <span className="text-[10px] capitalize text-stone-400">
                                {seasonLabel}
                              </span>
                              <span className="text-[8px] text-stone-300">·</span>
                            </div>
                            {(outfit.occasion || seasonLabel) && (
                              <p className="mt-1.5 text-[9px] uppercase tracking-[0.14em] text-stone-400">
                                {[outfit.occasion, seasonLabel].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSchedulingOutfit(outfit);
                            setScheduleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                          }}
                          className="mt-3 flex items-center gap-1.5 text-[9px] uppercase tracking-[0.13em] text-stone-400 transition-colors hover:text-stone-700"
                        >
                          <CalendarDays className="h-3 w-3" strokeWidth={1.5} />
                          Add to Calendar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {/* AI recommendations view */}
      {view === 'recommendations' && (
        <OutfitRecommendations
          items={activeItems}
          onSaveOutfit={handleSaveFromRecommendations}
          onEditOutfit={onEditRecommendation}
        />
      )}

      {view === 'style' && (
        <MyStyleTab
          startAtLoved={startAt === 'loved'}
          onFindPieces={onFindPieces}
          onTodaySaved={onTodaySaved}
        />
      )}

      {view === 'calendar' &&
        (() => {
          const year = calendarMonth.getFullYear();
          const month = calendarMonth.getMonth();
          const firstWeekday = new Date(year, month, 1).getDay();
          const daysInMonth = new Date(year, month + 1, 0).getDate();
          const cells = Array.from({ length: firstWeekday + daysInMonth }, (_, index) =>
            index < firstWeekday ? null : index - firstWeekday + 1,
          );
          return (
            <div className="mx-auto max-w-5xl">
              {calendarError && <p className="mb-4 text-[11px] text-red-700">{calendarError}</p>}
              <div className="mb-6 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => {
                    setCalendarMonth(new Date(year, month - 1, 1));
                    setSelectedDateKey(null);
                  }}
                  className="flex h-9 w-9 items-center justify-center border border-stone-200 text-stone-500 transition-colors hover:border-stone-400"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <h2 className="text-[14px] font-light uppercase tracking-[0.14em] text-stone-700">
                  {calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </h2>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => {
                    setCalendarMonth(new Date(year, month + 1, 1));
                    setSelectedDateKey(null);
                  }}
                  className="flex h-9 w-9 items-center justify-center border border-stone-200 text-stone-500 transition-colors hover:border-stone-400"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>

              <div className="grid grid-cols-7 border-l border-t border-stone-100">
                {WEEKDAYS.map((weekday) => (
                  <div
                    key={weekday}
                    className="border-b border-r border-stone-100 py-2 text-center text-[9px] uppercase text-stone-400 sm:tracking-[0.14em]"
                  >
                    {weekday}
                  </div>
                ))}
                {cells.map((day, index) => {
                  if (day === null)
                    return (
                      <div
                        key={`blank-${index}`}
                        className="min-h-24 border-b border-r border-stone-200/70 bg-[#FCFBF9]"
                      />
                    );
                  const dateKey = toDateKey(year, month, day);
                  const assignedIds = calendarAssignments[dateKey] ?? [];
                  const assigned = assignedIds
                    .map((id) => outfits.find((candidate) => candidate.id === id))
                    .filter((outfit): outfit is Outfit => Boolean(outfit));
                  const isToday =
                    year === today.getFullYear() &&
                    month === today.getMonth() &&
                    day === today.getDate();
                  return (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => {
                        setSelectedDateKey(dateKey);
                        setShowDayLookPicker(false);
                      }}
                      className={`relative min-h-24 border-b border-r border-stone-200/70 p-1 text-left transition-colors hover:bg-stone-50 sm:p-2 ${selectedDateKey === dateKey ? 'bg-stone-50' : 'bg-[#FCFBF9]'}`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center text-[10px] ${isToday ? 'rounded-full bg-stone-800 text-white' : 'text-stone-500'}`}
                      >
                        {day}
                      </span>
                      {assigned.length > 0 && (
                        <span className="mt-1 flex items-end justify-center">
                          {assigned.slice(0, 3).map((outfit, previewIndex) => (
                            <span
                              key={outfit.id}
                              className={`relative block h-12 w-9 overflow-hidden border border-white bg-stone-50/60 ${previewIndex > 0 ? '-ml-2 max-sm:hidden' : ''}`}
                              style={{ zIndex: previewIndex }}
                            >
                              <LookbookComposition
                                pieces={toLookbookPieces(getOutfitItems(outfit))}
                                mode="saved"
                              />
                            </span>
                          ))}
                          {/* A phone cell has room for one preview. */}
                          {assigned.length > 1 && (
                            <span className="ml-0.5 text-[8px] text-stone-500 sm:hidden">
                              +{assigned.length - 1}
                            </span>
                          )}
                          {assigned.length > 3 && (
                            <span className="ml-1 hidden text-[8px] text-stone-500 sm:inline">
                              +{assigned.length - 3}
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedDateKey && (
                <div
                  className="fixed inset-0 z-[170] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm"
                  onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setSelectedDateKey(null);
                  }}
                >
                  <div className="relative max-h-[85dvh] w-full max-w-3xl overflow-y-auto bg-white p-4 shadow-2xl sm:p-8">
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(null)}
                      aria-label="Close day details"
                      className="absolute right-4 top-4 z-[110] flex h-8 w-8 items-center justify-center rounded-full border border-stone-200 bg-white/90 text-stone-400 hover:text-stone-700"
                    >
                      <X className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                    <p className="pr-12 text-[11px] uppercase tracking-[0.14em] text-stone-500">
                      {selectedDateKey}
                    </p>
                    <div
                      className={`mt-5 grid gap-5 ${
                        selectedDateOutfits.length > 1
                          ? 'sm:grid-cols-2'
                          : 'mx-auto w-full max-w-md grid-cols-1'
                      }`}
                    >
                      {selectedDateOutfits.map((outfit) => (
                        <div key={outfit.id} className="relative">
                          <button
                            type="button"
                            aria-label={`Remove ${getDisplayName(outfit)} from ${selectedDateKey}`}
                            title="Remove look from calendar"
                            onClick={() =>
                              setPendingCalendarRemoval({ dateKey: selectedDateKey, outfit })
                            }
                            className="absolute right-2 top-2 z-[100] flex h-8 w-8 items-center justify-center rounded-full border border-stone-200/80 bg-white/90 text-stone-400 shadow-sm backdrop-blur-sm transition-colors hover:border-rose-200 hover:text-rose-500 focus:outline-none focus-visible:ring-1 focus-visible:ring-stone-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedOutfit(outfit)}
                            className="relative block aspect-[3/4] w-full overflow-hidden bg-white focus:outline-none focus-visible:ring-1 focus-visible:ring-stone-400"
                          >
                            <LookbookComposition
                              pieces={toLookbookPieces(getOutfitItems(outfit))}
                              mode="saved"
                            />
                          </button>
                          <div className="mt-3">
                            <div className="min-w-0">
                              <h3 className="truncate text-[12px] font-light tracking-[0.06em] text-stone-700">
                                {getDisplayName(outfit)}
                              </h3>
                              <p className="mt-1 text-[8px] uppercase tracking-[0.12em] text-stone-400">
                                {[
                                  outfit.occasion,
                                  Array.isArray(outfit.season)
                                    ? outfit.season.join(' · ')
                                    : outfit.season,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                      {selectedDateOutfits.length === 0 && (
                        <div className="col-span-full py-12 text-center text-[10px] uppercase tracking-[0.12em] text-stone-400">
                          No looks assigned to this date
                        </div>
                      )}
                    </div>
                    <div className="mt-6 border-t border-stone-100 pt-5">
                      <button
                        type="button"
                        onClick={() => setShowDayLookPicker((current) => !current)}
                        className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-stone-500 hover:text-stone-800"
                      >
                        <Plus className="h-3 w-3" strokeWidth={1.5} />
                        Add a Look
                      </button>
                      {showDayLookPicker && (
                        <SelectDropdown
                          value=""
                          onChange={(outfitId) => {
                            const outfit = outfits.find((candidate) => candidate.id === outfitId);
                            if (outfit) {
                              addLookToDate(selectedDateKey, outfit);
                              setShowDayLookPicker(false);
                            }
                          }}
                          options={[
                            { value: '', label: 'Add a look…' },
                            ...outfits.map((outfit) => ({
                              value: outfit.id,
                              label: getDisplayName(outfit),
                            })),
                          ]}
                          ariaLabel="Add a look to this date"
                          className="mt-3 w-full text-[11px]"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

      {selectedOutfit &&
        (() => {
          const entries = getOutfitItems(selectedOutfit);
          const displayName = getDisplayName(selectedOutfit);
          const seasonLabel = Array.isArray(selectedOutfit.season)
            ? selectedOutfit.season.join(' · ')
            : selectedOutfit.season;
          return (
            <div
              className="fixed inset-0 z-[180] flex items-center justify-center bg-stone-900/40 p-4 backdrop-blur-sm sm:p-8"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setSelectedOutfit(null);
              }}
            >
              <div className="relative flex max-h-full w-full max-w-5xl flex-col overflow-y-auto bg-white shadow-2xl md:flex-row">
                <button
                  type="button"
                  onClick={() => setSelectedOutfit(null)}
                  aria-label="Close look preview"
                  className="absolute right-4 top-4 z-[100] flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white/90 text-stone-500 shadow-sm"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
                <div className="relative mx-auto aspect-[3/4] w-[min(100%,45dvh)] flex-none overflow-hidden bg-stone-50/40 md:w-[min(100vw-21rem,61dvh,615px)]">
                  <LookbookComposition pieces={toLookbookPieces(entries)} mode="saved" />
                </div>
                <div className="flex w-full flex-col justify-end border-t border-stone-100 p-5 sm:p-7 md:w-64 md:flex-none md:border-l md:border-t-0 md:p-8">
                  <h2 className="text-lg font-light tracking-[0.08em] text-stone-700">
                    {displayName}
                  </h2>
                  {(selectedOutfit.occasion || seasonLabel) && (
                    <p className="mt-2 text-[10px] uppercase tracking-[0.15em] text-stone-400">
                      {[selectedOutfit.occasion, seasonLabel].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <div className="mt-8 flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const outfit = selectedOutfit;
                        setSelectedOutfit(null);
                        onEditOutfit(outfit);
                      }}
                      className="flex items-center justify-center gap-2 border border-stone-300 px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-stone-600 transition-colors hover:border-stone-500 hover:text-stone-800"
                    >
                      <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Edit Look
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSchedulingOutfit(selectedOutfit);
                        setScheduleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                      }}
                      className="flex items-center justify-center gap-2 border border-stone-300 px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-stone-600 transition-colors hover:border-stone-500 hover:text-stone-800"
                    >
                      <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Add to Calendar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {pendingDeleteId && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white p-7 shadow-2xl">
            <h3 className="text-[13px] font-light tracking-[0.08em] text-stone-700">
              Delete this look?
            </h3>
            <p className="mt-3 text-[11px] leading-relaxed text-stone-400">
              This will remove the saved look. Your wardrobe items will not be deleted.
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteOutfit(pendingDeleteId);
                  setPendingDeleteId(null);
                }}
                className="bg-stone-800 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {schedulingOutfit &&
        (() => {
          const year = scheduleMonth.getFullYear();
          const month = scheduleMonth.getMonth();
          const firstWeekday = new Date(year, month, 1).getDay();
          const daysInMonth = new Date(year, month + 1, 0).getDate();
          const cells = Array.from({ length: firstWeekday + daysInMonth }, (_, index) =>
            index < firstWeekday ? null : index - firstWeekday + 1,
          );
          return (
            <div
              className="fixed inset-0 z-[210] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setSchedulingOutfit(null);
              }}
            >
              <div className="max-h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl sm:p-7">
                <h3 className="text-[13px] font-light tracking-[0.08em] text-stone-700">
                  Add to Calendar
                </h3>
                <p className="mt-2 text-[10px] uppercase tracking-[0.13em] text-stone-400">
                  {getDisplayName(schedulingOutfit)}
                </p>
                <div className="mt-6 flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => setScheduleMonth(new Date(year, month - 1, 1))}
                    className="flex h-8 w-8 items-center justify-center text-stone-400 hover:text-stone-700"
                  >
                    <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                  <p className="text-[11px] uppercase tracking-[0.12em] text-stone-600">
                    {scheduleMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </p>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => setScheduleMonth(new Date(year, month + 1, 1))}
                    className="flex h-8 w-8 items-center justify-center text-stone-400 hover:text-stone-700"
                  >
                    <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-7">
                  {WEEKDAYS.map((weekday) => (
                    <div
                      key={weekday}
                      className="py-2 text-center text-[8px] uppercase tracking-[0.08em] text-stone-300"
                    >
                      {weekday.slice(0, 1)}
                    </div>
                  ))}
                  {cells.map((day, index) => {
                    if (day === null) return <span key={`schedule-blank-${index}`} />;
                    const dateKey = toDateKey(year, month, day);
                    const assignedCount = (calendarAssignments[dateKey] ?? []).length;
                    const isToday =
                      year === today.getFullYear() &&
                      month === today.getMonth() &&
                      day === today.getDate();
                    return (
                      <button
                        key={dateKey}
                        type="button"
                        onClick={() => addLookToDate(dateKey, schedulingOutfit)}
                        className={`relative mx-auto flex h-10 w-full max-w-10 items-center justify-center rounded-full text-[10px] transition-colors hover:bg-stone-100 ${isToday ? 'border border-stone-700 text-stone-800' : 'text-stone-500'}`}
                      >
                        {day}
                        {assignedCount > 0 && (
                          <span
                            className="absolute bottom-0 right-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-stone-700 px-0.5 text-[7px] text-white"
                            title={`${assignedCount} look${assignedCount === 1 ? '' : 's'} assigned`}
                          >
                            {assignedCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-6 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSchedulingOutfit(null)}
                    className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 hover:text-stone-700"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {pendingCalendarAdd && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white p-7 shadow-2xl">
            <p className="text-[12px] leading-relaxed text-stone-600">
              This date already has an outfit. Add another one?
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingCalendarAdd(null)}
                className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 hover:text-stone-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  appendLookToDate(pendingCalendarAdd.dateKey, pendingCalendarAdd.outfit.id)
                }
                className="bg-stone-800 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white hover:bg-stone-700"
              >
                Add Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingCalendarRemoval && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white p-7 shadow-2xl">
            <p className="text-[12px] leading-relaxed text-stone-600">
              Remove this look from the calendar?
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingCalendarRemoval(null)}
                className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 hover:text-stone-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  removeLookFromDate(
                    pendingCalendarRemoval.dateKey,
                    pendingCalendarRemoval.outfit.id,
                  )
                }
                className="bg-stone-800 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white hover:bg-stone-700"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
