import { useEffect, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import {
  ClothingItem,
  cleanupWardrobeItem,
  itemTypeHasSleeveLength,
  getPatternOptions,
  getFitOptions,
  getItemLengthOptions,
  getRiseOptions,
  getHeelHeightOptions,
  getBootLengthOptions,
  getBagSizeOptions,
  normalizeCategory,
} from '../lib/wardrobe';
import { useResolvedImageUrl } from '../lib/imageStorage';
import { useWears } from '../lib/auth';
import { categoryLabelFor, typeLabelFor } from '../lib/wears';

interface ItemDetailsModalProps {
  item: ClothingItem;
  onClose: () => void;
  onEdit: (item: ClothingItem) => void;
  /** Offered only for an archived item. */
  onRestore: (item: ClothingItem) => void;
  onStyleWithAI: (item: ClothingItem) => void;
  onStyle: (item: ClothingItem) => void;
  /** Offered on phones, where the closet's cards have no delete button. */
  onDelete: (item: ClothingItem) => void;
}

interface DetailProps {
  label: string;
  value?: string | string[];
}

function Detail({ label, value }: DetailProps) {
  const displayValue = Array.isArray(value) ? value.filter(Boolean).join(', ') : value;
  if (!displayValue) return null;

  return (
    <div>
      <dt className="mb-1 text-[9px] uppercase tracking-[0.16em] text-stone-400">{label}</dt>
      <dd className="text-[11px] capitalize leading-relaxed text-stone-600">{displayValue}</dd>
    </div>
  );
}

export function ItemDetailsModal({
  item: storedItem,
  onClose,
  onEdit,
  onRestore,
  onStyleWithAI,
  onStyle,
  onDelete,
}: ItemDetailsModalProps) {
  const wears = useWears();
  const item = cleanupWardrobeItem(storedItem);
  const colors = item.colors?.length ? item.colors : item.color ? [item.color] : [];
  const resolvedHighQualityCutoutUrl = useResolvedImageUrl(item.high_quality_cutout_url || '');
  const resolvedCatalogImageUrl = useResolvedImageUrl(item.image_url || '');
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(() => new Set());
  const imageCandidates = [
    ...(resolvedHighQualityCutoutUrl ? [resolvedHighQualityCutoutUrl] : []),
    ...(resolvedCatalogImageUrl ? [resolvedCatalogImageUrl] : []),
  ];
  const resolvedImageUrl = imageCandidates.find((url) => !failedImageUrls.has(url)) || '';
  const hasImage = Boolean(resolvedImageUrl.trim());

  useEffect(() => {
    setFailedImageUrls(new Set());
  }, [item.id, item.image_url, item.high_quality_cutout_url]);

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative grid max-h-[90dvh] w-full max-w-4xl overflow-y-auto bg-white shadow-2xl md:grid-cols-[1.15fr_1fr]"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close item details"
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center bg-white/90 text-stone-400 backdrop-blur-sm transition-colors hover:text-stone-700"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        <div className="flex min-h-[220px] items-center justify-center bg-stone-50/50 p-6 md:min-h-[620px] md:p-8">
          {hasImage ? (
            <img
              src={resolvedImageUrl}
              alt={item.name}
              onError={() =>
                setFailedImageUrls((current) => new Set(current).add(resolvedImageUrl))
              }
              className="h-full max-h-[42dvh] w-full object-contain object-center md:max-h-[560px]"
            />
          ) : (
            <div className="flex flex-col items-center text-stone-300">
              <ImagePlus className="mb-2 h-10 w-10" strokeWidth={1} />
              <span className="text-[10px] tracking-wide">No photo</span>
            </div>
          )}
        </div>

        <div className="flex flex-col px-6 py-8 md:px-10 md:py-14">
          <div className="mb-6 border-b border-stone-100 pb-6 pr-8">
            <p className="mb-2 text-[9px] uppercase tracking-[0.18em] text-stone-400">
              {categoryLabelFor(wears, normalizeCategory(item.category))}
            </p>
            <h2 className="text-2xl font-light tracking-wide text-stone-800">{item.name}</h2>
          </div>

          <dl className="grid grid-cols-2 gap-x-8 gap-y-6">
            <Detail label="Type" value={typeLabelFor(wears, item.sub_category ?? '')} />
            <Detail label="Colors" value={colors} />
            {getFitOptions(normalizeCategory(item.category), item.sub_category || '').length >
              0 && (
              <Detail
                label={
                  item.category === 'bottoms' && item.sub_category === 'Jeans' ? 'Fit / Cut' : 'Fit'
                }
                value={item.fit}
              />
            )}
            {getItemLengthOptions(normalizeCategory(item.category), item.sub_category || '')
              .length > 0 && <Detail label="Item Length" value={item.item_length} />}
            {itemTypeHasSleeveLength(normalizeCategory(item.category), item.sub_category || '') && (
              <Detail label="Sleeve Length" value={item.sleeve_length} />
            )}
            {getRiseOptions(normalizeCategory(item.category), item.sub_category || '').length >
              0 && <Detail label="Rise" value={item.rise} />}
            {getHeelHeightOptions(normalizeCategory(item.category), item.sub_category || '')
              .length > 0 && <Detail label="Heel Height" value={item.heel_height} />}
            {getBootLengthOptions(normalizeCategory(item.category), item.sub_category || '')
              .length > 0 && <Detail label="Boot Length" value={item.boot_length} />}
            {getBagSizeOptions(normalizeCategory(item.category), item.sub_category || '').length >
              0 && <Detail label="Size" value={item.bag_size} />}
            {getPatternOptions(normalizeCategory(item.category), item.sub_category || '').length >
              0 && <Detail label="Pattern" value={item.pattern} />}
            <Detail label="Style" value={item.style} />
            <Detail label="Season" value={item.season} />
            <Detail label="Brand" value={item.brand} />
          </dl>

          {item.notes && (
            <div className="mt-8 border-t border-stone-100 pt-6">
              <Detail label="Notes" value={item.notes} />
            </div>
          )}

          <div className="mt-auto grid items-stretch gap-2 pt-10 sm:grid-cols-[0.8fr_1.1fr_1.1fr] sm:gap-1.5 md:pt-12">
            <button
              type="button"
              onClick={() => onEdit(item)}
              className="whitespace-nowrap border border-stone-800 bg-stone-800 px-2 py-3 text-[10px] tracking-[0.1em] text-white transition-colors hover:bg-stone-700 sm:py-2.5 sm:text-[8px]"
            >
              EDIT ITEM
            </button>
            {item.archived ? (
              <button
                type="button"
                onClick={() => onRestore(item)}
                className="whitespace-nowrap border border-stone-800 bg-stone-800 px-2 py-3 text-[10px] tracking-[0.1em] text-white transition-colors hover:bg-stone-700 sm:col-span-2 sm:py-2.5 sm:text-[8px]"
              >
                RESTORE TO CLOSET
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onStyle(item)}
                  className="whitespace-nowrap border border-stone-800 bg-stone-800 px-2 py-3 text-[10px] tracking-[0.1em] text-white transition-colors hover:bg-stone-700 sm:py-2.5 sm:text-[8px]"
                >
                  STYLE THIS ITEM
                </button>
                <button
                  type="button"
                  onClick={() => onStyleWithAI(item)}
                  className="whitespace-nowrap border border-stone-800 bg-stone-800 px-2 py-3 text-[10px] tracking-[0.1em] text-white transition-colors hover:bg-stone-700 sm:py-2.5 sm:text-[8px]"
                >
                  STYLE WITH AI
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onDelete(item)}
              className="flex items-center justify-center gap-2 px-2 py-3 text-[12px] text-stone-500 sm:hidden"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
              {item.archived ? 'Delete' : 'Archive or delete'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
