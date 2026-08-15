import { useState } from 'react';
import { X, Save, Sparkles } from 'lucide-react';
import { ClothingItem, Occasion, Season } from '../lib/supabase';
import { StoredImage } from '../lib/imageStorage';
import { ClosetGrid } from './ClosetGrid';

interface OutfitBuilderProps {
  allItems: ClothingItem[];
  onSave: (name: string, occasion: Occasion, season: Season, itemIds: string[]) => Promise<void>;
  onClose: () => void;
}

const OCCASION_OPTIONS: Occasion[] = ['casual', 'work', 'party', 'date', 'travel'];
const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year'];

export function OutfitBuilder({ allItems, onSave, onClose }: OutfitBuilderProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [occasion, setOccasion] = useState<Occasion>('casual');
  const [season, setSeason] = useState<Season>('all year');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSelect = (item: ClothingItem) => {
    setSelectedIds((prev) =>
      prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
    );
  };

  const selectedItems = allItems.filter((i) => selectedIds.includes(i.id));

  const handleSave = async () => {
    if (!name.trim()) { setError('Name this look.'); return; }
    if (selectedIds.length === 0) { setError('Pick at least one piece.'); return; }
    setSaving(true);
    setError('');
    try {
      await onSave(name, occasion, season, selectedIds);
      onClose();
    } catch {
      setError('Something went wrong.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative ml-auto bg-white w-full max-w-4xl h-full flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-4 border-b border-stone-100 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-3.5 h-3.5 text-stone-400" strokeWidth={1.5} />
            <div>
              <h2 className="text-[13px] font-light tracking-[0.22em] uppercase text-stone-700">Create a Look</h2>
              <p className="text-[10px] text-stone-400 mt-0.5">Pick pieces from your wardrobe</p>
            </div>
          </div>
          <button onClick={onClose} className="text-stone-300 hover:text-stone-600 transition-colors">
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Closet items */}
          <div className="flex-1 overflow-y-auto p-7">
            <p className="text-[10px] text-stone-400 tracking-[0.14em] uppercase mb-5">
              {selectedIds.length > 0 ? `${selectedIds.length} piece${selectedIds.length > 1 ? 's' : ''} selected` : 'Tap pieces to select'}
            </p>
            <ClosetGrid
              items={allItems}
              loading={false}
              onToggleFavorite={() => {}}
              onDelete={() => {}}
              selectable
              selectedIds={selectedIds}
              onSelect={handleSelect}
            />
          </div>

          {/* Look panel */}
          <div className="w-64 border-l border-stone-100 flex flex-col flex-shrink-0">
            <div className="p-5 border-b border-stone-100 space-y-3.5">
              <div>
                <label className="block text-[10px] tracking-[0.16em] uppercase text-stone-400 mb-1.5">Look Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Autumn Sunday"
                  className="w-full text-[12px] text-stone-700 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500"
                />
              </div>
              <div>
                <label className="block text-[10px] tracking-[0.16em] uppercase text-stone-400 mb-1.5">Occasion</label>
                <select
                  value={occasion}
                  onChange={(e) => setOccasion(e.target.value as Occasion)}
                  className="w-full text-[12px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
                >
                  {OCCASION_OPTIONS.map((o) => (
                    <option key={o} value={o} className="capitalize">{o}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] tracking-[0.16em] uppercase text-stone-400 mb-1.5">Season</label>
                <select
                  value={season}
                  onChange={(e) => setSeason(e.target.value as Season)}
                  className="w-full text-[12px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
                >
                  {SEASON_OPTIONS.map((s) => (
                    <option key={s} value={s} className="capitalize">{s}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Selected pieces preview */}
            <div className="flex-1 overflow-y-auto p-5">
              <p className="text-[10px] tracking-[0.16em] uppercase text-stone-400 mb-3">In This Look</p>
              {selectedItems.length === 0 ? (
                <p className="text-[10px] text-stone-300 text-center py-8">No pieces yet</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {selectedItems.map((item) => (
                    <div key={item.id} className="relative group">
                      <div className="aspect-[3/4] overflow-hidden bg-stone-50/50 border border-stone-100">
                        <StoredImage storedUrl={item.image_url} alt={item.name} className="w-full h-full object-contain object-center" />
                      </div>
                      <button
                        onClick={() => setSelectedIds((prev) => prev.filter((id) => id !== item.id))}
                        className="absolute top-1 right-1 w-4 h-4 bg-white/90 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <X className="w-2 h-2 text-stone-500" strokeWidth={2} />
                      </button>
                      <p className="text-[9px] text-stone-500 mt-1 truncate">{item.name}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Save */}
            <div className="p-5 border-t border-stone-100">
              {error && <p className="text-[10px] text-rose-500 mb-2">{error}</p>}
              <button
                onClick={handleSave}
                disabled={saving}
                className="w-full flex items-center justify-center gap-2 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white py-2.5 hover:bg-stone-700 transition-colors disabled:opacity-50"
              >
                {saving ? (
                  <span className="w-2.5 h-2.5 border border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Save className="w-3 h-3" strokeWidth={1.5} />
                )}
                Save Look
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
