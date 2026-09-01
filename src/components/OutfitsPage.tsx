import { useEffect, useState } from 'react';
import { Edit3, Plus, Trash2, Layers, Sparkles, X } from 'lucide-react';
import { Outfit, ClothingItem, OutfitItem, Season, normalizeCategory, Category } from '../lib/supabase';
import { StoredImage } from '../lib/imageStorage';
import { getDefaultOutfitLayoutForCategory, getOutfitCanvasSizeForCategory } from '../lib/outfitLayout';
import { OutfitRecommendations } from './OutfitRecommendations';

interface OutfitsPageProps {
  outfits: Outfit[];
  allItems: ClothingItem[];
  loading: boolean;
  onBuildOutfit: () => void;
  onDeleteOutfit: (id: string) => void;
  onEditOutfit: (outfit: Outfit) => void;
  onSaveOutfitFromItems?: (items: ClothingItem[], name: string, occasion: string, season: Season) => Promise<void>;
}

type OutfitView = 'saved' | 'recommendations';
type ResolvedLookPiece = { outfitItem: OutfitItem; imageUrl: string; category: Category; alt: string };

function LookComposition({ entries }: { entries: ResolvedLookPiece[] }) {
  return (
    <>
      {entries.map(({ outfitItem, imageUrl, category, alt }, index) => {
        const categoryIndex = entries.slice(0, index).filter((entry) => entry.category === category).length;
        const fallback = getDefaultOutfitLayoutForCategory(category, categoryIndex);
        const hasSavedLayout =
          Number.isFinite(outfitItem.x) && Number.isFinite(outfitItem.y) && Number.isFinite(outfitItem.scale);
        const layout = hasSavedLayout
          ? {
              x: outfitItem.x!,
              y: outfitItem.y!,
              scale: outfitItem.scale!,
              zIndex: Number.isFinite(outfitItem.zIndex) ? outfitItem.zIndex! : fallback.zIndex,
              rotation: Number.isFinite(outfitItem.rotation) ? outfitItem.rotation! : 0,
            }
          : fallback;
        const canvasSize = getOutfitCanvasSizeForCategory(category);

        return (
          <div
            key={outfitItem.id}
            className="absolute"
            style={{
              left: `${layout.x * 100}%`,
              top: `${layout.y * 100}%`,
              width: `${canvasSize.width * layout.scale}%`,
              height: `${canvasSize.height * layout.scale}%`,
              transform: `translate(-50%, -50%) rotate(${layout.rotation}deg)`,
              zIndex: 20 + layout.zIndex,
            }}
          >
            <StoredImage
              storedUrl={imageUrl}
              alt={alt}
              className="h-full w-full object-contain object-center drop-shadow-[0_8px_10px_rgba(68,64,60,0.10)]"
            />
          </div>
        );
      })}
    </>
  );
}

export function OutfitsPage({
  outfits,
  allItems,
  loading,
  onBuildOutfit,
  onDeleteOutfit,
  onEditOutfit,
  onSaveOutfitFromItems,
}: OutfitsPageProps) {
  const [view, setView] = useState<OutfitView>('saved');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [selectedOutfit, setSelectedOutfit] = useState<Outfit | null>(null);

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
      .sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    return `Look ${chronologicalUnnamedOutfits.findIndex((candidate) => candidate.id === outfit.id) + 1}`;
  };

  const getOutfitItems = (
    outfit: Outfit
  ): ResolvedLookPiece[] => {
    if (!outfit.outfit_items) return [];
    return [...outfit.outfit_items]
      .sort((a, b) => a.position - b.position)
      .map((outfitItem) => {
        const item = allItems.find((candidate) => candidate.id === outfitItem.clothing_item_id);
        if (item) {
          return {
            outfitItem,
            imageUrl: item.image_url,
            category: normalizeCategory(item.category),
            alt: item.name,
          };
        }
        if (outfitItem.snapshot_image_ref && outfitItem.snapshot_category) {
          return {
            outfitItem,
            imageUrl: outfitItem.snapshot_image_ref,
            category: normalizeCategory(outfitItem.snapshot_category),
            alt: 'Saved wardrobe piece',
          };
        }
        return null;
      })
      .filter(
        (entry): entry is ResolvedLookPiece => entry !== null
      );
  };

  const handleSaveFromRecommendations = async (items: ClothingItem[], name: string) => {
    if (!onSaveOutfitFromItems) return;
    // Determine season from items
    const seasons = items.map((i) => {
      if (Array.isArray(i.season)) return i.season[0] || 'all year';
      return i.season || 'all year';
    });
    const season: Season = seasons.includes('all year') ? 'all year' : (seasons[0] as Season) || 'all year';
    await onSaveOutfitFromItems(items, name, 'casual', season);
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="animate-pulse">
            <div className="mb-4 aspect-[3/4] bg-stone-50" />
            <div className="h-2.5 bg-stone-50 rounded w-2/3 mb-1.5" />
            <div className="h-2 bg-stone-50/50 rounded w-1/3" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div>
      {/* Tab switcher */}
      <div className="flex border-b border-stone-100 mb-8">
        <button
          onClick={() => setView('saved')}
          className={`flex items-center gap-2 px-4 py-3 text-[10px] tracking-[0.16em] uppercase transition-colors ${
            view === 'saved'
              ? 'text-stone-700 border-b-2 border-stone-700'
              : 'text-stone-400 hover:text-stone-600'
          }`}
        >
          <Layers className="w-3 h-3" strokeWidth={1.5} />
          My Looks
          <span className="text-stone-300 ml-1">{outfits.length}</span>
        </button>
        <button
          onClick={() => setView('recommendations')}
          className={`flex items-center gap-2 px-4 py-3 text-[10px] tracking-[0.16em] uppercase transition-colors ${
            view === 'recommendations'
              ? 'text-stone-700 border-b-2 border-stone-700'
              : 'text-stone-400 hover:text-stone-600'
          }`}
        >
          <Sparkles className="w-3 h-3" strokeWidth={1.5} />
          AI Ideas
        </button>
      </div>

      {/* Saved outfits view */}
      {view === 'saved' && (
        <>
          {outfits.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-32 text-center">
              <div className="w-16 h-16 bg-stone-50 rounded-full flex items-center justify-center mb-5">
                <Layers className="w-6 h-6 text-stone-300" strokeWidth={1.2} />
              </div>
              <p className="text-[13px] text-stone-500 tracking-[0.18em] uppercase mb-2">Your lookbook is waiting</p>
              <p className="text-[11px] text-stone-400 mb-8 max-w-[240px] leading-relaxed">
                Create your first look from pieces in your closet.
              </p>
              <button
                onClick={onBuildOutfit}
                className="flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase text-stone-500 hover:text-stone-800 border border-stone-200 hover:border-stone-400 px-5 py-2.5 transition-colors duration-200"
              >
                <Plus className="w-3 h-3" strokeWidth={1.5} />
                Create a Look
              </button>
            </div>
          ) : (
            <>
              <div className="mb-8 flex justify-end">
                <button
                  onClick={onBuildOutfit}
                  className="flex items-center gap-1.5 text-[11px] tracking-[0.14em] uppercase text-stone-500 hover:text-stone-800 transition-colors duration-200"
                >
                  <Plus className="w-3 h-3" strokeWidth={1.5} />
                  New Look
                </button>
              </div>

              <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                {outfits.map((outfit) => {
                  const entries = getOutfitItems(outfit);
                  const seasonLabel = Array.isArray(outfit.season) ? outfit.season.join(' · ') : outfit.season;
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
                        <LookComposition entries={entries} />
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setPendingDeleteId(outfit.id);
                          }}
                          aria-label={`Delete ${displayName}`}
                          title="Delete look"
                          className="absolute right-3 top-3 z-[100] flex h-8 w-8 items-center justify-center rounded-full border border-stone-200/80 bg-white/90 text-stone-400 opacity-0 shadow-sm backdrop-blur-sm transition-all hover:border-rose-200 hover:text-rose-500 focus:opacity-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-stone-400 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      </div>

                      {/* Info */}
                      <div className="px-1 pt-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="text-[14px] font-light tracking-[0.06em] text-stone-700">{displayName}</h3>
                            <div className="hidden">
                              <span className="text-[10px] text-stone-400 capitalize">{outfit.occasion}</span>
                              <span className="text-[8px] text-stone-300">·</span>
                              <span className="text-[10px] text-stone-400 capitalize">{seasonLabel}</span>
                              <span className="text-[8px] text-stone-300">·</span>
                            </div>
                            {(outfit.occasion || seasonLabel) && (
                              <p className="mt-1.5 text-[9px] uppercase tracking-[0.14em] text-stone-400">
                                {[outfit.occasion, seasonLabel].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>

                        </div>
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
        <OutfitRecommendations onSaveOutfit={handleSaveFromRecommendations} />
      )}

      {selectedOutfit && (() => {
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
            <div className="relative flex max-h-full w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl md:flex-row">
              <button
                type="button"
                onClick={() => setSelectedOutfit(null)}
                aria-label="Close look preview"
                className="absolute right-4 top-4 z-[100] flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white/90 text-stone-500 shadow-sm"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <div className="relative mx-auto aspect-[3/4] min-h-0 w-full max-w-[620px] flex-1 overflow-hidden bg-stone-50/40 md:h-[min(82vh,820px)] md:w-auto">
                <LookComposition entries={entries} />
              </div>
              <div className="flex w-full flex-col justify-end border-t border-stone-100 p-7 md:w-64 md:border-l md:border-t-0 md:p-8">
                <h2 className="text-lg font-light tracking-[0.08em] text-stone-700">{displayName}</h2>
                {(selectedOutfit.occasion || seasonLabel) && (
                  <p className="mt-2 text-[10px] uppercase tracking-[0.15em] text-stone-400">
                    {[selectedOutfit.occasion, seasonLabel].filter(Boolean).join(' · ')}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const outfit = selectedOutfit;
                    setSelectedOutfit(null);
                    onEditOutfit(outfit);
                  }}
                  className="mt-8 flex items-center justify-center gap-2 border border-stone-300 px-5 py-3 text-[10px] uppercase tracking-[0.16em] text-stone-600 transition-colors hover:border-stone-500 hover:text-stone-800"
                >
                  <Edit3 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Edit Look
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {pendingDeleteId && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white p-7 shadow-2xl">
            <h3 className="text-[13px] font-light tracking-[0.08em] text-stone-700">Delete this look?</h3>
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
    </div>
  );
}
