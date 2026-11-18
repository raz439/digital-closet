import { Heart, Trash2, ImagePlus } from 'lucide-react';
import { ClothingItem } from '../lib/supabase';
import { useResolvedImageUrl } from '../lib/imageStorage';

interface ClothingCardProps {
  item: ClothingItem;
  onToggleFavorite: (id: string, current: boolean) => void;
  onDelete: (id: string) => void;
  onViewDetails?: (item: ClothingItem) => void;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: (item: ClothingItem) => void;
}

export function ClothingCard({
  item,
  onToggleFavorite,
  onDelete,
  onViewDetails,
  selectable,
  selected,
  onSelect,
}: ClothingCardProps) {
  const handleClick = () => {
    if (selectable && onSelect) {
      onSelect(item);
    } else if (onViewDetails) {
      onViewDetails(item);
    }
  };

  const resolvedImageUrl = useResolvedImageUrl(item.image_url || '');
  const hasImage = resolvedImageUrl.trim() !== '';

  return (
    <div
      onClick={handleClick}
      className={`group relative flex flex-col transition-all duration-300 ${
        selectable || onViewDetails ? 'cursor-pointer' : ''
      } ${selected ? 'ring-2 ring-stone-400 ring-offset-4 ring-offset-white' : ''}`}
    >
      {/* Image container */}
      <div className="relative overflow-hidden bg-stone-50/50 aspect-[3/4] border border-stone-100 group-hover:border-stone-200 transition-colors duration-300">
        {hasImage ? (
          <img
            src={resolvedImageUrl}
            alt={item.name}
            className="w-full h-full object-contain object-center transition-transform duration-500 group-hover:scale-[1.02]"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100">
            <ImagePlus className="w-8 h-8 text-stone-300 mb-2" strokeWidth={1} />
            <p className="text-[10px] text-stone-400">No photo</p>
          </div>
        )}

        {/* Hover actions */}
        {!selectable && (
          <div className="absolute bottom-0 left-0 right-0 p-2 flex items-center justify-end gap-1.5">
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(item.id); }}
              className="w-7 h-7 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center hover:bg-white opacity-0 group-hover:opacity-100 transition-all duration-200"
            >
              <Trash2 className="w-3 h-3 text-stone-400 hover:text-rose-400 transition-colors" strokeWidth={1.5} />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); onToggleFavorite(item.id, item.favorite); }}
              className={`w-7 h-7 bg-white/90 backdrop-blur-sm rounded-full flex items-center justify-center hover:bg-white transition-all duration-200 ${item.favorite ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
            >
              <Heart
                className={`w-3 h-3 transition-colors ${item.favorite ? 'fill-rose-400 text-rose-400' : 'text-stone-400'}`}
                strokeWidth={1.5}
              />
            </button>
          </div>
        )}

        {/* Selected indicator */}
        {selected && (
          <div className="absolute inset-0 bg-stone-900/10 flex items-center justify-center">
            <div className="w-7 h-7 bg-stone-800 rounded-full flex items-center justify-center">
              <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* Minimal card information */}
      <div className="pt-2.5 pb-1">
        <p className="text-[11px] text-stone-700 tracking-wide truncate">{item.name}</p>
        {(item.brand || item.sub_category) && (
          <p className="mt-1 truncate text-[10px] capitalize tracking-wide text-stone-400">
            {[item.brand, item.sub_category].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}
