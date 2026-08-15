import { ClothingItem } from '../lib/supabase';
import { ClothingCard } from './ClothingCard';
import { Plus, Shirt } from 'lucide-react';

interface ClosetGridProps {
  items: ClothingItem[];
  loading: boolean;
  onToggleFavorite: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onViewDetails?: (item: ClothingItem) => void;
  onAddItem?: () => void;
  selectable?: boolean;
  selectedIds?: string[];
  onSelect?: (item: ClothingItem) => void;
  hasActiveFilters?: boolean;
}

export function ClosetGrid({
  items,
  loading,
  onToggleFavorite,
  onDelete,
  onViewDetails,
  onAddItem,
  selectable,
  selectedIds,
  onSelect,
  hasActiveFilters,
}: ClosetGridProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-6 gap-y-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-pulse">
            <div className="bg-stone-50 aspect-[3/4] mb-3" />
            <div className="h-2.5 bg-stone-50 rounded mb-1.5 w-3/4" />
            <div className="h-2 bg-stone-50/50 rounded w-1/2" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0 && !hasActiveFilters) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <div className="w-16 h-16 bg-stone-50 rounded-full flex items-center justify-center mb-5">
          <Shirt className="w-6 h-6 text-stone-300" strokeWidth={1.2} />
        </div>
        <p className="text-[13px] text-stone-500 tracking-[0.18em] uppercase mb-2">Your wardrobe awaits</p>
        <p className="text-[11px] text-stone-400 mb-8 max-w-[240px] leading-relaxed">
          Add the pieces you own to start creating outfits
        </p>
        {onAddItem && (
          <button
            onClick={onAddItem}
            className="flex items-center gap-2 text-[11px] tracking-[0.14em] uppercase text-stone-500 hover:text-stone-800 border border-stone-200 hover:border-stone-400 px-5 py-2.5 transition-colors duration-200"
          >
            <Plus className="w-3 h-3" strokeWidth={1.5} />
            Add a Piece
          </button>
        )}
      </div>
    );
  }

  if (items.length === 0 && hasActiveFilters) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <p className="text-[13px] text-stone-400 tracking-[0.14em] uppercase mb-2">No pieces match</p>
        <p className="text-[11px] text-stone-300">Try different filters</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-6 gap-y-8">
      {items.map((item) => (
        <ClothingCard
          key={item.id}
          item={item}
          onToggleFavorite={onToggleFavorite}
          onDelete={onDelete}
          onViewDetails={onViewDetails}
          selectable={selectable}
          selected={selectedIds?.includes(item.id)}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
