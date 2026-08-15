import { useState } from 'react';
import { Plus, Trash2, Layers, Sparkles } from 'lucide-react';
import { Outfit, ClothingItem, Season } from '../lib/supabase';
import { StoredImage } from '../lib/imageStorage';
import { OutfitRecommendations } from './OutfitRecommendations';

interface OutfitsPageProps {
  outfits: Outfit[];
  allItems: ClothingItem[];
  loading: boolean;
  onBuildOutfit: () => void;
  onDeleteOutfit: (id: string) => void;
  onSaveOutfitFromItems?: (items: ClothingItem[], name: string, occasion: string, season: Season) => Promise<void>;
}

type OutfitView = 'saved' | 'recommendations';

export function OutfitsPage({
  outfits,
  allItems,
  loading,
  onBuildOutfit,
  onDeleteOutfit,
  onSaveOutfitFromItems,
}: OutfitsPageProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [view, setView] = useState<OutfitView>('saved');

  const getOutfitItems = (outfit: Outfit): ClothingItem[] => {
    if (!outfit.outfit_items) return [];
    return outfit.outfit_items
      .sort((a, b) => a.position - b.position)
      .map((oi) => allItems.find((item) => item.id === oi.clothing_item_id))
      .filter((item): item is ClothingItem => !!item);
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="animate-pulse">
            <div className="bg-stone-50 aspect-[4/3] mb-3" />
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
              <p className="text-[13px] text-stone-500 tracking-[0.18em] uppercase mb-2">No looks saved</p>
              <p className="text-[11px] text-stone-400 mb-8 max-w-[240px] leading-relaxed">
                Combine pieces from your wardrobe into outfits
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
              <div className="flex justify-end mb-6">
                <button
                  onClick={onBuildOutfit}
                  className="flex items-center gap-1.5 text-[11px] tracking-[0.14em] uppercase text-stone-500 hover:text-stone-800 transition-colors duration-200"
                >
                  <Plus className="w-3 h-3" strokeWidth={1.5} />
                  New Look
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {outfits.map((outfit) => {
                  const items = getOutfitItems(outfit);
                  return (
                    <div
                      key={outfit.id}
                      className="group relative border border-stone-100 hover:border-stone-200 transition-all duration-300"
                      onMouseEnter={() => setHoveredId(outfit.id)}
                      onMouseLeave={() => setHoveredId(null)}
                    >
                      {/* Piece collage */}
                      <div className="grid grid-cols-3 gap-px bg-stone-100 p-px">
                        {items.slice(0, 3).map((item, i) => (
                          <div key={i} className="aspect-[3/4] overflow-hidden bg-white">
                            <StoredImage
                              storedUrl={item.image_url}
                              alt={item.name}
                              className="w-full h-full object-contain object-center"
                            />
                          </div>
                        ))}
                        {items.length < 3 &&
                          Array.from({ length: 3 - items.length }).map((_, i) => (
                            <div key={`empty-${i}`} className="aspect-[3/4] bg-stone-50" />
                          ))}
                      </div>

                      {/* Info */}
                      <div className="p-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="text-[12px] text-stone-700 tracking-wide">{outfit.name}</h3>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[10px] text-stone-400 capitalize">{outfit.occasion}</span>
                              <span className="text-[8px] text-stone-300">·</span>
                              <span className="text-[10px] text-stone-400 capitalize">{outfit.season}</span>
                              <span className="text-[8px] text-stone-300">·</span>
                              <span className="text-[10px] text-stone-400">
                                {items.length} piece{items.length !== 1 ? 's' : ''}
                              </span>
                            </div>
                          </div>

                          {hoveredId === outfit.id && (
                            <button
                              onClick={() => onDeleteOutfit(outfit.id)}
                              className="text-stone-300 hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          )}
                        </div>

                        {items.length > 3 && (
                          <div className="flex gap-1 mt-3 overflow-hidden">
                            {items.slice(3).map((item) => (
                              <div
                                key={item.id}
                                className="w-8 h-10 overflow-hidden flex-shrink-0 bg-white border border-stone-100"
                              >
                                <StoredImage
                                  storedUrl={item.image_url}
                                  alt={item.name}
                                  className="w-full h-full object-contain object-center"
                                />
                              </div>
                            ))}
                          </div>
                        )}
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
    </div>
  );
}
