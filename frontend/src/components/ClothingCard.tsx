import { useState } from 'react';
import { ArchiveRestore, Heart, Trash2, ImagePlus } from 'lucide-react';
import { ClothingItem } from '../lib/wardrobe';
import { getCardTransform, PHONE_CARD_ASPECT } from '../lib/garmentScale';
import { measureGarment, useResolvedImageUrl } from '../lib/imageStorage';
import type { VisibleImageBounds } from '../lib/imageStorage';
import { useWears } from '../lib/auth';
import { typeLabelFor } from '../lib/wears';

interface ClothingCardProps {
  item: ClothingItem;
  onToggleFavorite: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onRestore?: (id: string) => void;
  onViewDetails?: (item: ClothingItem) => void;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: (item: ClothingItem) => void;
  /** A phone's card is lower and shows less; its piece is deleted from the details window. */
  phone?: boolean;
}

export function ClothingCard({
  item,
  onToggleFavorite,
  onDelete,
  onRestore,
  onViewDetails,
  selectable,
  selected,
  onSelect,
  phone = false,
}: ClothingCardProps) {
  const wears = useWears();
  const handleClick = () => {
    if (selectable && onSelect) {
      onSelect(item);
    } else if (onViewDetails) {
      onViewDetails(item);
    }
  };

  const resolvedImageUrl = useResolvedImageUrl(item.preview_url || item.image_url || '');
  const hasImage = resolvedImageUrl.trim() !== '';
  // Undefined until the photo loads; null when the garment cannot be told from the background.
  const [bounds, setBounds] = useState<VisibleImageBounds | null>();

  return (
    <div
      onClick={handleClick}
      className={`group relative flex flex-col transition-all duration-300 ${
        selectable || onViewDetails ? 'cursor-pointer' : ''
      } ${selected ? 'ring-2 ring-stone-400 ring-offset-4 ring-offset-white' : ''}`}
    >
      {/* Image container */}
      <div className="relative aspect-[3/4] overflow-hidden border border-stone-100 bg-stone-50/50 transition-colors duration-300 group-hover:border-stone-200 max-sm:aspect-[6/7]">
        {hasImage ? (
          <div className="h-full w-full transition-transform duration-500 group-hover:scale-[1.02]">
            <img
              src={resolvedImageUrl}
              alt={item.name}
              onLoad={(event) => setBounds(measureGarment(event.currentTarget))}
              onError={() => setBounds(null)}
              style={{
                transform: bounds
                  ? getCardTransform(item, bounds, phone ? PHONE_CARD_ASPECT : undefined)
                  : undefined,
              }}
              className={`h-full w-full object-contain object-center transition-opacity duration-200 ${bounds === undefined ? 'opacity-0' : ''}`}
              loading="lazy"
            />
          </div>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-stone-100">
            <ImagePlus className="mb-2 h-8 w-8 text-stone-300" strokeWidth={1} />
            <p className="text-[10px] text-stone-400">No photo</p>
          </div>
        )}

        {/* Hover actions */}
        {!selectable && (
          <div className="absolute bottom-0 left-0 right-0 flex items-center justify-end gap-1.5 p-2">
            {onRestore && (
              <button
                aria-label={`Restore ${item.name}`}
                title="Restore to closet"
                onClick={(e) => {
                  e.stopPropagation();
                  onRestore(item.id);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-stone-400 backdrop-blur-sm transition-colors duration-200 hover:bg-white hover:text-stone-700 touch:h-9 touch:w-9"
              >
                <ArchiveRestore className="h-3 w-3" strokeWidth={1.5} />
              </button>
            )}
            {!phone && (
              <button
                aria-label={`Delete ${item.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(item.id);
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 opacity-0 backdrop-blur-sm transition-all duration-200 hover:bg-white group-hover:opacity-100 touch:h-9 touch:w-9 touch:opacity-100"
              >
                <Trash2
                  className="h-3 w-3 text-stone-400 transition-colors hover:text-rose-400"
                  strokeWidth={1.5}
                />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(item.id, item.favorite);
              }}
              className={`flex h-7 w-7 items-center justify-center rounded-full bg-white/90 backdrop-blur-sm transition-all duration-200 hover:bg-white touch:h-9 touch:w-9 ${item.favorite ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 touch:opacity-100'}`}
            >
              <Heart
                className={`h-3 w-3 transition-colors ${item.favorite ? 'fill-rose-400 text-rose-400' : 'text-stone-400'}`}
                strokeWidth={1.5}
              />
            </button>
          </div>
        )}

        {/* Selected indicator */}
        {selected && (
          <div className="absolute inset-0 flex items-center justify-center bg-stone-900/10">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-stone-800">
              <svg
                className="h-3.5 w-3.5 text-white"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Minimal card information */}
      <div className="pb-1 pt-2.5 max-sm:pb-0 max-sm:pt-1.5">
        <p className="truncate text-[11px] tracking-wide text-stone-700 max-sm:text-[13px] max-sm:tracking-normal">
          {item.name}
        </p>
        {!phone && (item.brand || item.sub_category) && (
          <p className="mt-1 truncate text-[10px] capitalize tracking-wide text-stone-400">
            {[item.brand, typeLabelFor(wears, item.sub_category ?? '')].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}
