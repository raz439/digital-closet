import { ClothingItem } from '../lib/wardrobe';
import { useIsPhone } from '../lib/useIsPhone';
import { ClothingCard } from './ClothingCard';
import { Plus, Shirt } from 'lucide-react';

interface ClosetGridProps {
  items: ClothingItem[];
  loading: boolean;
  onToggleFavorite: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onViewDetails?: (item: ClothingItem) => void;
  onAddItem?: () => void;
  /** Set only in the archive view. */
  onRestore?: (id: string) => void;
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
  onRestore,
  selectable,
  selectedIds,
  onSelect,
  hasActiveFilters,
}: ClosetGridProps) {
  const phone = useIsPhone();
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="animate-pulse">
            <div className="mb-3 aspect-[3/4] bg-stone-50 max-sm:aspect-[6/7]" />
            <div className="mb-1.5 h-2.5 w-3/4 rounded bg-stone-50" />
            <div className="h-2 w-1/2 rounded bg-stone-50/50" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0 && !hasActiveFilters && onRestore) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <p className="mb-2 text-[13px] uppercase tracking-[0.14em] text-stone-400">
          Nothing in the archive
        </p>
        <p className="max-w-[260px] text-[11px] leading-relaxed text-stone-400">
          When you delete a piece, you can choose to move it here instead
        </p>
      </div>
    );
  }

  if (items.length === 0 && !hasActiveFilters) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-stone-50">
          <Shirt className="h-6 w-6 text-stone-300" strokeWidth={1.2} />
        </div>
        <p className="mb-2 text-[13px] uppercase tracking-[0.18em] text-stone-500">
          Your wardrobe awaits
        </p>
        <p className="mb-8 max-w-[240px] text-[11px] leading-relaxed text-stone-400">
          Add the pieces you own to start creating outfits
        </p>
        {onAddItem && (
          <button
            onClick={onAddItem}
            className="flex items-center gap-2 border border-stone-200 px-5 py-2.5 text-[11px] uppercase tracking-[0.14em] text-stone-500 transition-colors duration-200 hover:border-stone-400 hover:text-stone-800"
          >
            <Plus className="h-3 w-3" strokeWidth={1.5} />
            Add a Piece
          </button>
        )}
      </div>
    );
  }

  if (items.length === 0 && hasActiveFilters) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <p className="mb-2 text-[13px] uppercase tracking-[0.14em] text-stone-400">
          No pieces match
        </p>
        <p className="text-[11px] text-stone-300">Try different filters</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-8 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-8">
      {items.map((item) => (
        <ClothingCard
          key={item.id}
          item={item}
          onToggleFavorite={onToggleFavorite}
          onDelete={onDelete}
          onRestore={onRestore}
          onViewDetails={onViewDetails}
          selectable={selectable}
          selected={selectedIds?.includes(item.id)}
          onSelect={onSelect}
          phone={phone}
        />
      ))}
    </div>
  );
}
