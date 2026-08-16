import { useState, useEffect } from 'react';
import { Sparkles, RefreshCw, Loader2, ChevronDown, ChevronUp, Check } from 'lucide-react';
import { ClothingItem, Season, getLocalItems } from '../lib/supabase';
import { StoredImage } from '../lib/imageStorage';
import { generateOutfits, Outfit } from '../lib/outfitRecommendations';

interface OutfitRecommendationsProps {
  onSaveOutfit?: (items: ClothingItem[], name: string) => Promise<void>;
}

const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year' as Season];

export function OutfitRecommendations({ onSaveOutfit }: OutfitRecommendationsProps) {
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [season, setSeason] = useState<Season>('all year' as Season);
  const [expandedOutfit, setExpandedOutfit] = useState<number | null>(null);
  const [savingOutfit, setSavingOutfit] = useState<number | null>(null);
  const [outfitNames, setOutfitNames] = useState<Record<number, string>>({});

  useEffect(() => {
    generateRecommendations();
  }, [season]);

  const generateRecommendations = async () => {
    setLoading(true);
    setError(null);
    setOutfits([]);

    try {
      const items = getLocalItems();

      const seasonItems =
        season === 'all year'
          ? items
          : items.filter((i) => {
              const itemSeasons = Array.isArray(i.season) ? i.season : [i.season];
              return itemSeasons.includes(season) || itemSeasons.includes('all year' as Season);
            });

      if (seasonItems.length < 2) {
        setError(season === 'all year' ? 'Add at least 2 items to generate outfits' : `Not enough items for ${season}`);
        setLoading(false);
        return;
      }

      const recommendations = generateOutfits(seasonItems, 10);

      if (recommendations.length === 0) {
        setError('Could not generate outfit combinations. Try adding more items.');
      } else {
        setOutfits(recommendations);
      }
    } catch (err) {
      console.error('Error generating recommendations:', err);
      setError('Could not generate recommendations');
    } finally {
      setLoading(false);
    }
  };

  const toggleOutfit = (index: number) => {
    setExpandedOutfit(expandedOutfit === index ? null : index);
  };

  const handleSaveOutfit = async (index: number) => {
    const outfit = outfits[index];
    const items = [outfit.top, outfit.bottom, outfit.dress, outfit.shoes, outfit.bag, outfit.jacket].filter(Boolean) as ClothingItem[];
    const name = outfitNames[index] || `Outfit ${index + 1}`;

    if (!onSaveOutfit) return;

    setSavingOutfit(index);
    try {
      await onSaveOutfit(items, name);
    } catch (err) {
      console.error('Error saving outfit:', err);
    } finally {
      setSavingOutfit(null);
    }
  };

  const getOutfitItems = (outfit: Outfit): ClothingItem[] => {
    return [outfit.top, outfit.bottom, outfit.dress, outfit.shoes, outfit.bag, outfit.jacket].filter(Boolean) as ClothingItem[];
  };

  const scoreColor = (score: number): string => {
    if (score >= 35) return 'text-emerald-600';
    if (score >= 25) return 'text-amber-600';
    return 'text-rose-500';
  };

  const scoreBar = (score: number, max: number = 50): React.ReactNode => (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1 bg-stone-100 overflow-hidden">
        <div
          className={`h-full transition-all ${
            score >= max * 0.7 ? 'bg-emerald-400' : score >= max * 0.5 ? 'bg-amber-400' : 'bg-rose-400'
          }`}
          style={{ width: `${Math.min((score / max) * 100, 100)}%` }}
        />
      </div>
      <span className={`text-[9px] ${scoreColor(score)}`}>{Math.round(score)}</span>
    </div>
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 space-y-3">
        <Loader2 className="w-6 h-6 text-stone-400 animate-spin" strokeWidth={1.5} />
        <p className="text-[10px] text-stone-400 tracking-wide">Generating outfit recommendations...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-stone-400" strokeWidth={1.5} />
          <h3 className="text-[11px] font-light tracking-[0.18em] uppercase text-stone-500">Outfit Ideas</h3>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={season}
            onChange={(e) => setSeason(e.target.value as Season)}
            className="text-[10px] text-stone-500 border border-stone-200 bg-transparent px-2 py-1 focus:outline-none focus:border-stone-400 capitalize"
          >
            {SEASON_OPTIONS.map((s) => (
              <option key={s} value={s} className="capitalize">
                {s}
              </option>
            ))}
          </select>

          <button
            onClick={generateRecommendations}
            className="text-stone-400 hover:text-stone-600 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {error && (
        <div className="text-center py-8">
          <p className="text-[10px] text-stone-400">{error}</p>
        </div>
      )}

      {/* Outfit list */}
      {!error && outfits.length > 0 && (
        <div className="space-y-3">
          {outfits.map((outfit, idx) => {
            const items = getOutfitItems(outfit);
            return (
              <div
                key={idx}
                className="border border-stone-100 bg-white overflow-hidden"
              >
                {/* Outfit header */}
                <button
                  onClick={() => toggleOutfit(idx)}
                  className="w-full flex items-center justify-between px-4 py-3 hover:bg-stone-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex items-center -space-x-2">
                      {items.slice(0, 4).map((item, i) => (
                        <div
                          key={item.id + i}
                          className="w-8 h-10 bg-stone-50 border border-white overflow-hidden shadow-sm"
                        >
                          {item.image_url ? (
                            <StoredImage
                              storedUrl={item.image_url}
                              alt={item.name}
                              className="w-full h-full object-cover object-center"
                            />
                          ) : (
                            <div className="w-full h-full bg-stone-100" />
                          )}
                        </div>
                      ))}
                      {items.length > 4 && (
                        <div className="w-8 h-10 bg-stone-100 border border-white flex items-center justify-center">
                          <span className="text-[9px] text-stone-400">+{items.length - 4}</span>
                        </div>
                      )}
                    </div>

                    <span className="text-[10px] text-stone-400">Outfit {idx + 1}</span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-[9px] text-stone-400 uppercase tracking-wide">Score</div>
                      <div className={`text-[13px] font-light ${scoreColor(outfit.score)}`}>
                        {Math.round(outfit.score)}
                      </div>
                    </div>
                    {expandedOutfit === idx ? (
                      <ChevronUp className="w-4 h-4 text-stone-400" strokeWidth={1.5} />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-stone-400" strokeWidth={1.5} />
                    )}
                  </div>
                </button>

                {/* Expanded details */}
                {expandedOutfit === idx && (
                  <div className="px-4 pb-4 pt-1 space-y-4 border-t border-stone-50">
                    {/* Items preview */}
                    <div className="flex gap-3 overflow-x-auto pb-2">
                      {items.map((item) => (
                        <div key={item.id} className="flex-shrink-0">
                          <div className="w-20 h-24 bg-stone-50 border border-stone-100 overflow-hidden mb-1">
                            {item.image_url ? (
                              <StoredImage
                                storedUrl={item.image_url}
                                alt={item.name}
                                className="w-full h-full object-cover object-center"
                              />
                            ) : (
                              <div className="w-full h-full bg-stone-100" />
                            )}
                          </div>
                          <p className="text-[9px] text-stone-500 truncate w-20">{item.name}</p>
                          <p className="text-[8px] text-stone-300 capitalize">{item.category}</p>
                        </div>
                      ))}
                    </div>

                    {/* Why recommended */}
                    {outfit.reasons.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[9px] text-stone-400 uppercase tracking-wide">Why recommended</p>
                        <ul className="space-y-1">
                          {outfit.reasons.map((reason, i) => (
                            <li key={i} className="text-[9px] text-stone-600 flex items-start gap-2">
                              <span className="text-stone-300 mt-0.5">•</span>
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Save outfit */}
                    {onSaveOutfit && (
                      <div className="flex gap-2 pt-2 border-t border-stone-50">
                        <input
                          type="text"
                          value={outfitNames[idx] || `Outfit ${idx + 1}`}
                          onChange={(e) =>
                            setOutfitNames((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          placeholder="Outfit name"
                          className="flex-1 text-[10px] text-stone-600 placeholder-stone-300 border border-stone-100 bg-transparent px-3 py-2 focus:outline-none focus:border-stone-300"
                        />
                        <button
                          onClick={() => handleSaveOutfit(idx)}
                          disabled={savingOutfit === idx}
                          className="flex items-center gap-1.5 text-[9px] tracking-wide bg-stone-800 text-white px-4 py-2 hover:bg-stone-700 transition-colors disabled:opacity-50"
                        >
                          {savingOutfit === idx ? (
                            <Loader2 className="w-3 h-3 animate-spin" strokeWidth={1.5} />
                          ) : (
                            <Check className="w-3 h-3" strokeWidth={2} />
                          )}
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
