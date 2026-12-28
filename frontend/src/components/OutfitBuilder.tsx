import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowUp, Check, RotateCw, Ruler, Save, Sparkles, Undo2, X } from 'lucide-react';
import {
  Category,
  ClothingItem,
  Occasion,
  Outfit,
  Season,
  normalizeCategory,
} from '../lib/wardrobe';
import { FULL_IMAGE_BOUNDS, getVisibleImageBounds, StoredImage } from '../lib/imageStorage';
import type { VisibleImageBounds } from '../lib/imageStorage';
import { hasWhiteColor, LookImage } from '../lib/lookImageRendering';
import {
  clampOutfitLayout,
  addItemToDefaultLookLayout,
  createDefaultLookLayouts,
  getDefaultOutfitLayoutForCategory,
  getOutfitCanvasSizeForCategory,
  resizeLayout,
  sizeDefaultLayout,
} from '../lib/outfitLayout';
import type { OutfitCanvasLayout } from '../lib/outfitLayout';
import { SelectDropdown } from './SelectDropdown';

interface OutfitBuilderProps {
  allItems: ClothingItem[];
  onSave: (
    name: string,
    occasion: Occasion,
    season: Season,
    itemIds: string[],
    layouts?: Record<string, OutfitCanvasLayout>,
  ) => Promise<void>;
  onClose: () => void;
  existingOutfit?: Outfit | null;
  initialItemId?: string | null;
  initialItemIds?: string[];
  initialLayouts?: Record<string, OutfitCanvasLayout>;
}

const OCCASION_OPTIONS: Occasion[] = ['casual', 'work', 'party', 'date', 'travel'];
const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year'];
const WARDROBE_CATEGORIES: Array<{ value: Category; label: string }> = [
  { value: 'tops', label: 'Tops' },
  { value: 'bottoms', label: 'Bottoms' },
  { value: 'dresses', label: 'Dresses & Jumpsuits' },
  { value: 'knitwear', label: 'Knitwear' },
  { value: 'jackets-coats', label: 'Jackets & Coats' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'bags', label: 'Bags' },
  { value: 'accessories', label: 'Accessories' },
];

const CONTROL_PADDING_PX = 8;

function mapBoundsToRenderedImage(
  bounds: VisibleImageBounds,
  outerWidth: number,
  outerHeight: number,
): VisibleImageBounds {
  if (!bounds.sourceWidth || !bounds.sourceHeight || outerWidth <= 0 || outerHeight <= 0)
    return bounds;

  const containScale = Math.min(outerWidth / bounds.sourceWidth, outerHeight / bounds.sourceHeight);
  const renderedWidth = bounds.sourceWidth * containScale;
  const renderedHeight = bounds.sourceHeight * containScale;
  const offsetX = (outerWidth - renderedWidth) / 2;
  const offsetY = (outerHeight - renderedHeight) / 2;
  const left = Math.max(0, offsetX + bounds.x * renderedWidth - CONTROL_PADDING_PX);
  const top = Math.max(0, offsetY + bounds.y * renderedHeight - CONTROL_PADDING_PX);
  const right = Math.min(
    outerWidth,
    offsetX + (bounds.x + bounds.width) * renderedWidth + CONTROL_PADDING_PX,
  );
  const bottom = Math.min(
    outerHeight,
    offsetY + (bounds.y + bounds.height) * renderedHeight + CONTROL_PADDING_PX,
  );

  return {
    x: left / outerWidth,
    y: top / outerHeight,
    width: (right - left) / outerWidth,
    height: (bottom - top) / outerHeight,
  };
}

function normalizeLayerOrder(
  currentLayouts: Record<string, OutfitCanvasLayout>,
  itemIds: string[],
): Record<string, OutfitCanvasLayout> {
  const orderedIds = [...itemIds].sort((a, b) => {
    const difference = currentLayouts[a].zIndex - currentLayouts[b].zIndex;
    return difference || itemIds.indexOf(a) - itemIds.indexOf(b);
  });

  return orderedIds.reduce<Record<string, OutfitCanvasLayout>>(
    (next, id, zIndex) => ({ ...next, [id]: { ...currentLayouts[id], zIndex } }),
    { ...currentLayouts },
  );
}

export function OutfitBuilder({
  allItems,
  onSave,
  onClose,
  existingOutfit,
  initialItemId,
  initialItemIds = [],
  initialLayouts = {},
}: OutfitBuilderProps) {
  const initialOutfitItems = [...(existingOutfit?.outfit_items ?? [])].sort(
    (a, b) => a.position - b.position,
  );
  const savedInitialIds = initialOutfitItems
    .filter((outfitItem) => allItems.some((item) => item.id === outfitItem.clothing_item_id))
    .map((outfitItem) => outfitItem.clothing_item_id);
  const validSuggestedIds = initialItemIds.filter((id) => allItems.some((item) => item.id === id));
  const initialIds = !existingOutfit
    ? validSuggestedIds.length > 0
      ? validSuggestedIds
      : initialItemId && allItems.some((item) => item.id === initialItemId)
        ? [initialItemId]
        : []
    : savedInitialIds;
  const defaultInitialLayouts = createDefaultLookLayouts(
    initialIds
      .map((id) => allItems.find((item) => item.id === id))
      .filter((item): item is ClothingItem => Boolean(item)),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);
  const [layouts, setLayouts] = useState<Record<string, OutfitCanvasLayout>>(() =>
    initialOutfitItems.reduce<Record<string, OutfitCanvasLayout>>(
      (current, outfitItem, index) => {
        if (!initialIds.includes(outfitItem.clothing_item_id)) return current;
        const liveItem = allItems.find((item) => item.id === outfitItem.clothing_item_id)!;
        const fallback = getDefaultOutfitLayoutForCategory(liveItem.category, index);
        current[outfitItem.clothing_item_id] = {
          x: Number.isFinite(outfitItem.x) ? outfitItem.x! : fallback.x,
          y: Number.isFinite(outfitItem.y) ? outfitItem.y! : fallback.y,
          scale: Number.isFinite(outfitItem.scale) ? outfitItem.scale! : fallback.scale,
          rotation: Number.isFinite(outfitItem.rotation) ? outfitItem.rotation! : fallback.rotation,
          zIndex: Number.isFinite(outfitItem.zIndex) ? outfitItem.zIndex! : fallback.zIndex,
        };
        return current;
      },
      initialIds.reduce<Record<string, OutfitCanvasLayout>>((current, id) => {
        if (defaultInitialLayouts[id])
          current[id] = initialLayouts[id] ?? defaultInitialLayouts[id];
        return current;
      }, {}),
    ),
  );
  const [activeCanvasId, setActiveCanvasId] = useState<string | null>(initialIds[0] ?? null);
  // The look before each change, latest last, for the Undo button.
  const [history, setHistory] = useState<
    { selectedIds: string[]; layouts: Record<string, OutfitCanvasLayout> }[]
  >([]);
  const [name, setName] = useState(existingOutfit?.name ?? '');
  const [occasion, setOccasion] = useState<Occasion>(existingOutfit?.occasion ?? 'casual');
  const [season, setSeason] = useState<Season>(() => {
    const savedSeason = existingOutfit?.season;
    return (Array.isArray(savedSeason) ? savedSeason[0] : savedSeason) ?? 'all year';
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // New pieces that still need their real size, which waits for their photo to load.
  const unsizedIds = useRef(
    new Set(existingOutfit ? [] : initialIds.filter((id) => !initialLayouts[id])),
  );
  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 0, height: 0 });
  const dragRef = useRef<{ id: string; pointerId: number; recorded: boolean } | null>(null);
  const transformRef = useRef<
    | {
        kind: 'resize';
        id: string;
        pointerId: number;
        recorded: boolean;
        centerX: number;
        centerY: number;
        startDistance: number;
        startScale: number;
      }
    | {
        kind: 'rotate';
        id: string;
        pointerId: number;
        recorded: boolean;
        centerX: number;
        centerY: number;
        startAngle: number;
        startRotation: number;
      }
    | null
  >(null);

  const recordForUndo = () => setHistory((prev) => [...prev, { selectedIds, layouts }]);

  /** One undo step per drag, resize or rotate: recorded on its first movement. */
  const recordGestureOnce = (gesture: { recorded: boolean }) => {
    if (gesture.recorded) return;
    gesture.recorded = true;
    recordForUndo();
  };

  const undo = () => {
    const previous = history[history.length - 1];
    if (!previous) return;
    setSelectedIds(previous.selectedIds);
    setLayouts(previous.layouts);
    setHistory(history.slice(0, -1));
    if (activeCanvasId && !previous.selectedIds.includes(activeCanvasId)) setActiveCanvasId(null);
  };

  // Runs after every render, so the shortcut always undoes from the current look.
  useEffect(() => {
    const undoOnShortcut = (event: KeyboardEvent) => {
      // The physical key, so it also works with a Hebrew keyboard layout.
      if (event.code !== 'KeyZ' || !(event.ctrlKey || event.metaKey)) return;
      if (event.shiftKey || event.altKey) return;
      // In a text field, Ctrl+Z undoes typing.
      if (event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      if (!dragRef.current && !transformRef.current) undo();
    };
    document.addEventListener('keydown', undoOnShortcut);
    return () => document.removeEventListener('keydown', undoOnShortcut);
  });

  const handleSelect = (item: ClothingItem) => {
    recordForUndo();
    if (selectedIds.includes(item.id)) {
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      setLayouts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      if (activeCanvasId === item.id) setActiveCanvasId(null);
      return;
    }

    unsizedIds.current.add(item.id);
    const nextSelectedIds = [...selectedIds, item.id];
    setSelectedIds(nextSelectedIds);
    setLayouts((prev) => {
      const layoutsWithDefault = addItemToDefaultLookLayout(prev, selectedPieces, item);
      const newItemLayout = layoutsWithDefault[item.id];
      const existingZIndexes = Object.values(prev).map((layout) => layout.zIndex);

      if (!existingZIndexes.includes(newItemLayout.zIndex)) {
        return { ...prev, [item.id]: newItemLayout };
      }

      const category = normalizeCategory(item.category);
      const isLayer =
        category === 'jackets-coats' ||
        category === 'outerwear' ||
        (category === 'knitwear' && selectedPieces.some((piece) => piece.category === 'tops'));
      const zIndex = isLayer
        ? Math.min(...existingZIndexes) - 1
        : Math.max(...existingZIndexes) + 1;

      return { ...prev, [item.id]: { ...newItemLayout, zIndex } };
    });
    setActiveCanvasId(item.id);
  };

  const selectedPieces = selectedIds
    .map((id) => {
      const item = allItems.find((candidate) => candidate.id === id);
      if (item) {
        return {
          id,
          name: item.name,
          imageUrl: item.high_quality_cutout_url || item.image_url,
          fallbackImageUrl: item.high_quality_cutout_url ? item.image_url : undefined,
          category: normalizeCategory(item.category),
          sub_category: item.sub_category,
          isWhite: hasWhiteColor(item.colors, item.color),
        };
      }
      return null;
    })
    .filter(
      (
        piece,
      ): piece is {
        id: string;
        name: string;
        imageUrl: string;
        fallbackImageUrl: string | undefined;
        category: Category;
        sub_category: string | undefined;
        isWhite: boolean;
      } => piece !== null,
    );
  const [visibleBounds, setVisibleBounds] = useState<Record<string, VisibleImageBounds>>({});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateDimensions = () => {
      const rectangle = canvas.getBoundingClientRect();
      setCanvasDimensions({ width: rectangle.width, height: rectangle.height });
    };
    updateDimensions();
    const observer = new ResizeObserver(updateDimensions);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  // One string that changes only when the selected pieces or their images change.
  const selectedImagesKey = selectedPieces
    .map((piece) => `${piece.id}:${piece.imageUrl}:${piece.fallbackImageUrl ?? ''}`)
    .join('|');

  useEffect(() => {
    let active = true;
    selectedPieces.forEach((piece) => {
      void getVisibleImageBounds(piece.imageUrl, piece.fallbackImageUrl).then((bounds) => {
        if (!active) return;
        setVisibleBounds((current) => ({ ...current, [piece.id]: bounds }));
        const item = allItems.find((candidate) => candidate.id === piece.id);
        if (!item || !unsizedIds.current.delete(piece.id)) return;
        setLayouts((current) =>
          current[piece.id]
            ? { ...current, [piece.id]: sizeDefaultLayout(current[piece.id], item, bounds) }
            : current,
        );
      });
    });
    return () => {
      active = false;
    };
    // selectedPieces is a new array on every render, so depending on it would
    // reload the image bounds every render. selectedImagesKey changes only when
    // the pieces really change.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see comment above
  }, [selectedImagesKey]);

  /** Give every piece its real size, keeping it where it is on the canvas. */
  const fitSizes = () => {
    recordForUndo();
    setLayouts((current) => {
      const next = { ...current };
      for (const id of selectedIds) {
        const item = allItems.find((candidate) => candidate.id === id);
        if (item && visibleBounds[id] && next[id])
          next[id] = resizeLayout(next[id], item, visibleBounds[id]);
      }
      return next;
    });
  };

  const removeSelected = (itemId: string) => {
    recordForUndo();
    setSelectedIds((prev) => prev.filter((id) => id !== itemId));
    setLayouts((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    if (activeCanvasId === itemId) setActiveCanvasId(null);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, itemId: string) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id: itemId, pointerId: event.pointerId, recorded: false };
    setActiveCanvasId(itemId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const canvas = canvasRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !canvas) return;
    recordGestureOnce(drag);

    const bounds = canvas.getBoundingClientRect();
    const nextPosition = clampOutfitLayout({
      ...(layouts[drag.id] ?? { x: 0.5, y: 0.5, scale: 1, zIndex: 10, rotation: 0 }),
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    });
    setLayouts((prev) => ({ ...prev, [drag.id]: nextPosition }));
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleResizeStart = (
    event: ReactPointerEvent<HTMLButtonElement>,
    itemId: string,
    itemElement: HTMLDivElement,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const bounds = itemElement.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    event.currentTarget.setPointerCapture(event.pointerId);
    transformRef.current = {
      kind: 'resize',
      id: itemId,
      pointerId: event.pointerId,
      recorded: false,
      centerX,
      centerY,
      startDistance: Math.max(1, Math.hypot(event.clientX - centerX, event.clientY - centerY)),
      startScale: layouts[itemId]?.scale ?? 1,
    };
  };

  const handleRotateStart = (
    event: ReactPointerEvent<HTMLButtonElement>,
    itemId: string,
    itemElement: HTMLDivElement,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const bounds = itemElement.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    event.currentTarget.setPointerCapture(event.pointerId);
    transformRef.current = {
      kind: 'rotate',
      id: itemId,
      pointerId: event.pointerId,
      recorded: false,
      centerX,
      centerY,
      startAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
      startRotation: layouts[itemId]?.rotation ?? 0,
    };
  };

  const handleTransformMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const interaction = transformRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    recordGestureOnce(interaction);

    if (interaction.kind === 'resize') {
      const distance = Math.hypot(
        event.clientX - interaction.centerX,
        event.clientY - interaction.centerY,
      );
      const scale = interaction.startScale * (distance / interaction.startDistance);
      setLayouts((prev) => ({
        ...prev,
        [interaction.id]: clampOutfitLayout({ ...prev[interaction.id], scale }),
      }));
      return;
    }

    const angle = Math.atan2(
      event.clientY - interaction.centerY,
      event.clientX - interaction.centerX,
    );
    const rawRotation =
      interaction.startRotation + ((angle - interaction.startAngle) * 180) / Math.PI;
    const rotation = ((((rawRotation + 180) % 360) + 360) % 360) - 180;
    setLayouts((prev) => ({
      ...prev,
      [interaction.id]: { ...prev[interaction.id], rotation },
    }));
  };

  const handleTransformEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (transformRef.current?.pointerId !== event.pointerId) return;
    transformRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const moveLayer = (itemId: string, direction: 'forward' | 'backward') => {
    recordForUndo();
    setLayouts((prev) => {
      const normalized = normalizeLayerOrder(prev, selectedIds);
      const orderedIds = [...selectedIds].sort(
        (a, b) => normalized[a].zIndex - normalized[b].zIndex,
      );
      const currentIndex = orderedIds.indexOf(itemId);
      const targetIndex = direction === 'forward' ? currentIndex + 1 : currentIndex - 1;
      if (currentIndex < 0 || targetIndex < 0 || targetIndex >= orderedIds.length) return prev;

      [orderedIds[currentIndex], orderedIds[targetIndex]] = [
        orderedIds[targetIndex],
        orderedIds[currentIndex],
      ];
      return orderedIds.reduce<Record<string, OutfitCanvasLayout>>(
        (next, id, zIndex) => ({
          ...next,
          [id]: { ...normalized[id], zIndex },
        }),
        { ...normalized },
      );
    });
  };

  const handleSave = async () => {
    if (selectedIds.length === 0) {
      setError('Pick at least one piece.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(name.trim(), occasion, season, selectedIds, layouts);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Something went wrong.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white">
        {/* Header */}
        <div className="flex flex-shrink-0 items-center justify-between border-b border-stone-100 px-4 py-4 sm:px-7">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.5} />
            <div>
              <h2 className="text-[13px] font-light uppercase tracking-[0.22em] text-stone-700">
                {existingOutfit ? 'Edit Look' : 'Create a Look'}
              </h2>
              <p className="mt-0.5 text-[10px] text-stone-400">Pick pieces from your wardrobe</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-stone-300 transition-colors hover:text-stone-600"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Phone: one column, canvas first. Tablet: closet beside the canvas, details below it. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pane:grid pane:grid-cols-[250px_minmax(0,1fr)] pane:grid-rows-[minmax(0,1fr)_auto] pane:overflow-hidden lg:grid lg:grid-cols-[minmax(0,0.72fr)_minmax(420px,1fr)_minmax(230px,0.42fr)] lg:grid-rows-1 lg:overflow-hidden">
          {/* Closet items */}
          <section className="order-2 border-b border-stone-100 p-4 pane:order-none pane:row-span-2 pane:min-w-0 pane:overflow-y-auto pane:border-b-0 pane:border-r sm:p-5 lg:order-none lg:row-span-1 lg:min-w-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-7">
            <div className="mb-5 flex items-end justify-between gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-[0.18em] text-stone-500">Wardrobe</p>
                <p className="mt-1 text-[10px] text-stone-300">
                  Select pieces to add them to the canvas
                </p>
              </div>
              <p className="whitespace-nowrap text-[9px] uppercase tracking-[0.12em] text-stone-400">
                {selectedIds.length > 0 ? `${selectedIds.length} selected` : 'Tap to select'}
              </p>
            </div>
            <div className="min-w-0 space-y-8">
              {WARDROBE_CATEGORIES.map((category) => {
                const categoryItems = allItems.filter(
                  (item) =>
                    normalizeCategory(item.category) === category.value &&
                    // An archived piece is offered only in a look that already has it.
                    (!item.archived || initialIds.includes(item.id)),
                );
                if (categoryItems.length === 0) return null;

                return (
                  <section key={category.value} className="min-w-0">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h3 className="text-[9px] font-medium uppercase tracking-[0.18em] text-stone-500">
                        {category.label}
                      </h3>
                      <span className="text-[8px] tabular-nums text-stone-300">
                        {categoryItems.length}
                      </span>
                    </div>
                    <div className="flex max-w-full snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain scroll-smooth pb-3 [scrollbar-color:#d6d3d1_transparent] [scrollbar-width:thin]">
                      {categoryItems.map((item) => {
                        const selected = selectedIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelect(item)}
                            aria-pressed={selected}
                            className="group w-[92px] flex-none snap-start text-left sm:w-[104px]"
                          >
                            <div
                              className={`relative aspect-[3/4] overflow-hidden border bg-stone-50/50 transition-all duration-200 ${
                                selected
                                  ? 'border-stone-500 ring-1 ring-stone-400 ring-offset-2 ring-offset-white'
                                  : 'border-stone-100 group-hover:border-stone-300'
                              }`}
                            >
                              <StoredImage
                                storedUrl={item.image_url}
                                alt={item.name}
                                loading="lazy"
                                fallback={
                                  <div className="flex h-full w-full items-center justify-center px-2 text-center text-[9px] text-stone-300">
                                    No photo
                                  </div>
                                }
                                className="h-full w-full object-contain object-center transition-transform duration-300 group-hover:scale-[1.02]"
                              />
                              {selected && (
                                <div className="absolute inset-0 flex items-center justify-center bg-stone-900/10">
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-800 text-white shadow-sm">
                                    <Check className="h-3 w-3" strokeWidth={2.5} />
                                  </span>
                                </div>
                              )}
                            </div>
                            <p
                              className="mt-2 truncate text-[9px] tracking-[0.03em] text-stone-600"
                              title={item.name}
                            >
                              {item.name}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </section>

          {/* Editorial look canvas */}
          <section className="order-1 flex flex-none flex-col border-b border-stone-100 bg-stone-50/40 p-4 pane:order-none pane:min-h-0 sm:p-5 lg:order-none lg:min-h-0 lg:border-b-0 lg:border-r">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.2em] text-stone-500">Your Look</p>
              <div className="flex items-center gap-4">
                {selectedPieces.length > 0 && (
                  <p className="hidden text-[9px] uppercase tracking-[0.1em] text-stone-300 sm:block">
                    Select · drag · resize
                  </p>
                )}
                {selectedPieces.length > 0 && (
                  <button
                    type="button"
                    onClick={fitSizes}
                    title="Give every piece its real size next to the others"
                    className="-my-2 flex items-center gap-1.5 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-600 transition-colors hover:text-stone-900 touch:-my-3 touch:py-3"
                  >
                    <Ruler className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Fit sizes
                  </button>
                )}
                <button
                  type="button"
                  onClick={undo}
                  disabled={history.length === 0}
                  title="Undo the last change (Ctrl+Z)"
                  className="-my-2 flex items-center gap-1.5 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-600 transition-colors hover:text-stone-900 disabled:cursor-not-allowed disabled:text-stone-300 touch:-my-3 touch:py-3"
                >
                  <Undo2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Undo
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center pane:[container-type:size] lg:[container-type:size]">
              <div
                ref={canvasRef}
                onPointerDown={(event) => {
                  if (event.target === event.currentTarget) setActiveCanvasId(null);
                }}
                className="relative aspect-[3/4] w-[min(100%,max(260px,75dvh-9rem))] flex-none overflow-hidden border border-stone-100 bg-white shadow-[0_18px_50px_rgba(87,83,78,0.05)] pane:w-[min(100cqw,75cqh)] lg:w-[min(100cqw,75cqh)]"
              >
                {selectedPieces.length === 0 ? (
                  <div className="absolute inset-0 flex items-center justify-center px-10 text-center">
                    <p className="max-w-[210px] text-[10px] uppercase leading-5 tracking-[0.14em] text-stone-300">
                      Select pieces from your closet to build a look
                    </p>
                  </div>
                ) : (
                  <>
                    {selectedPieces.map((item) => {
                      const category = item.category;
                      const categoryIndex = selectedPieces
                        .filter((candidate) => candidate.category === category)
                        .findIndex((candidate) => candidate.id === item.id);

                      const layout =
                        layouts[item.id] ??
                        getDefaultOutfitLayoutForCategory(category, categoryIndex);
                      const canvasSize = getOutfitCanvasSizeForCategory(category);
                      const sourceBounds = visibleBounds[item.id] ?? FULL_IMAGE_BOUNDS;
                      const bounds = mapBoundsToRenderedImage(
                        sourceBounds,
                        (canvasDimensions.width * canvasSize.width * layout.scale) / 100,
                        (canvasDimensions.height * canvasSize.height * layout.scale) / 100,
                      );

                      return (
                        <div
                          key={item.id}
                          className="pointer-events-none absolute"
                          style={{
                            left: `${layout.x * 100}%`,
                            top: `${layout.y * 100}%`,
                            width: `${canvasSize.width * layout.scale}%`,
                            height: `${canvasSize.height * layout.scale}%`,
                            transform: 'translate(-50%, -50%)',
                            zIndex: 20 + layout.zIndex,
                          }}
                        >
                          <div
                            className="relative h-full w-full"
                            style={{ transform: `rotate(${layout.rotation}deg)` }}
                          >
                            <LookImage
                              storedUrl={item.imageUrl}
                              fallbackStoredUrl={item.fallbackImageUrl}
                              isWhite={item.isWhite}
                              alt={item.name}
                              draggable={false}
                              className={`pointer-events-none absolute inset-0 h-full w-full select-none object-contain object-center ${item.isWhite ? 'drop-shadow-[0_2px_2px_rgba(68,64,60,0.14)]' : 'drop-shadow-[0_12px_12px_rgba(68,64,60,0.10)]'}`}
                            />
                            <button
                              type="button"
                              onPointerDown={(event) => handlePointerDown(event, item.id)}
                              onPointerMove={handlePointerMove}
                              onPointerUp={handlePointerEnd}
                              onPointerCancel={handlePointerEnd}
                              aria-label={`Move ${item.name}`}
                              className="pointer-events-auto absolute cursor-grab touch-none bg-transparent focus:outline-none active:cursor-grabbing"
                              style={{
                                left: `${bounds.x * 100}%`,
                                top: `${bounds.y * 100}%`,
                                width: `${bounds.width * 100}%`,
                                height: `${bounds.height * 100}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {activeCanvasId &&
                      (() => {
                        const item = selectedPieces.find(
                          (candidate) => candidate.id === activeCanvasId,
                        );
                        if (!item) return null;
                        const categoryIndex = selectedPieces
                          .filter((candidate) => candidate.category === item.category)
                          .findIndex((candidate) => candidate.id === item.id);
                        const layout =
                          layouts[item.id] ??
                          getDefaultOutfitLayoutForCategory(item.category, categoryIndex);
                        const canvasSize = getOutfitCanvasSizeForCategory(item.category);
                        const sourceBounds = visibleBounds[item.id] ?? FULL_IMAGE_BOUNDS;
                        const bounds = mapBoundsToRenderedImage(
                          sourceBounds,
                          (canvasDimensions.width * canvasSize.width * layout.scale) / 100,
                          (canvasDimensions.height * canvasSize.height * layout.scale) / 100,
                        );
                        const orderedIds = [...selectedIds].sort(
                          (a, b) => (layouts[a]?.zIndex ?? 0) - (layouts[b]?.zIndex ?? 0),
                        );
                        const layerPosition = orderedIds.indexOf(item.id);

                        return (
                          <div
                            className="pointer-events-none absolute z-[1000]"
                            style={{
                              left: `${layout.x * 100}%`,
                              top: `${layout.y * 100}%`,
                              width: `${canvasSize.width * layout.scale}%`,
                              height: `${canvasSize.height * layout.scale}%`,
                              transform: 'translate(-50%, -50%)',
                            }}
                          >
                            <div
                              className="relative h-full w-full"
                              style={{ transform: `rotate(${layout.rotation}deg)` }}
                            >
                              <div
                                data-control-box
                                className="pointer-events-none absolute border border-stone-400/70 ring-1 ring-white/80"
                                style={{
                                  left: `${bounds.x * 100}%`,
                                  top: `${bounds.y * 100}%`,
                                  width: `${bounds.width * 100}%`,
                                  height: `${bounds.height * 100}%`,
                                }}
                              >
                                {[
                                  ['left-0 top-0 -translate-x-1/2 -translate-y-1/2', 'nwse-resize'],
                                  ['right-0 top-0 translate-x-1/2 -translate-y-1/2', 'nesw-resize'],
                                  [
                                    'bottom-0 left-0 -translate-x-1/2 translate-y-1/2',
                                    'nesw-resize',
                                  ],
                                  [
                                    'bottom-0 right-0 translate-x-1/2 translate-y-1/2',
                                    'nwse-resize',
                                  ],
                                ].map(([position, cursor]) => (
                                  <button
                                    key={position}
                                    type="button"
                                    onPointerDown={(event) => {
                                      event.stopPropagation();
                                      const controlBox =
                                        event.currentTarget.closest('[data-control-box]');
                                      if (controlBox instanceof HTMLDivElement)
                                        handleResizeStart(event, item.id, controlBox);
                                    }}
                                    onPointerMove={handleTransformMove}
                                    onPointerUp={handleTransformEnd}
                                    onPointerCancel={handleTransformEnd}
                                    aria-label={`Resize ${item.name}`}
                                    className={`pointer-events-auto absolute z-20 h-3 w-3 touch-none rounded-full border border-stone-500 bg-white shadow-sm touch:h-5 touch:w-5 ${position}`}
                                    style={{ cursor }}
                                  />
                                ))}
                                <div className="absolute left-1/2 top-0 h-7 w-px -translate-x-1/2 -translate-y-full bg-stone-400/70" />
                                <button
                                  type="button"
                                  onPointerDown={(event) => {
                                    event.stopPropagation();
                                    const controlBox =
                                      event.currentTarget.closest('[data-control-box]');
                                    if (controlBox instanceof HTMLDivElement)
                                      handleRotateStart(event, item.id, controlBox);
                                  }}
                                  onPointerMove={handleTransformMove}
                                  onPointerUp={handleTransformEnd}
                                  onPointerCancel={handleTransformEnd}
                                  aria-label={`Rotate ${item.name}`}
                                  title="Rotate"
                                  className="pointer-events-auto absolute left-1/2 top-0 z-20 flex h-6 w-6 -translate-x-1/2 -translate-y-[calc(100%+26px)] cursor-grab touch-none items-center justify-center rounded-full border border-stone-300 bg-white text-stone-500 shadow-sm active:cursor-grabbing"
                                >
                                  <RotateCw className="h-3 w-3" strokeWidth={1.5} />
                                </button>
                                <div
                                  className="pointer-events-auto absolute left-1/2 top-full z-30 mt-2 flex -translate-x-1/2 items-center rounded-full border border-stone-200 bg-white px-1 shadow-md"
                                  onPointerDown={(event) => event.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => moveLayer(item.id, 'backward')}
                                    disabled={layerPosition <= 0}
                                    title="Send backward"
                                    aria-label={`Send ${item.name} backward`}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-800 disabled:cursor-not-allowed disabled:text-stone-300 disabled:opacity-60"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveLayer(item.id, 'forward')}
                                    disabled={layerPosition >= orderedIds.length - 1}
                                    title="Bring forward"
                                    aria-label={`Bring ${item.name} forward`}
                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-800 disabled:cursor-not-allowed disabled:text-stone-300 disabled:opacity-60"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  </button>
                                  <div className="mx-1 h-4 w-px bg-stone-200" />
                                  <button
                                    type="button"
                                    onClick={() => removeSelected(item.id)}
                                    title={`Remove ${item.name} from this look`}
                                    aria-label={`Remove ${item.name} from this look`}
                                    className="flex h-8 w-8 items-center justify-center rounded-full text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-800"
                                  >
                                    <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Look details */}
          <section className="order-3 flex flex-col pane:order-none lg:order-none lg:min-h-0">
            <div className="flex-1 space-y-5 p-4 sm:p-5 lg:overflow-y-auto lg:p-7">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-stone-500">
                  Look Details
                </p>
                <p className="mt-1 text-[10px] text-stone-300">Give your edit a finishing touch</p>
              </div>

              <div className="space-y-5 pane:grid pane:grid-cols-3 pane:items-end pane:gap-5 pane:space-y-0 lg:block lg:space-y-5">
                <div>
                  <label className="mb-1.5 block text-[10px] uppercase tracking-[0.16em] text-stone-400">
                    Look Name{' '}
                    <span className="normal-case tracking-normal text-stone-300">optional</span>
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Autumn Sunday"
                    className="w-full border-0 border-b border-stone-200 bg-transparent py-2 text-[12px] text-stone-700 placeholder-stone-300 focus:border-stone-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[10px] uppercase tracking-[0.16em] text-stone-400">
                    Occasion{' '}
                    <span className="normal-case tracking-normal text-stone-300">optional</span>
                  </label>
                  <SelectDropdown
                    value={occasion}
                    onChange={(value) => setOccasion(value as Occasion)}
                    options={OCCASION_OPTIONS.map((option) => ({ value: option, label: option }))}
                    ariaLabel="Occasion"
                    capitalizeOptions
                    className="w-full text-[12px]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[10px] uppercase tracking-[0.16em] text-stone-400">
                    Season{' '}
                    <span className="normal-case tracking-normal text-stone-300">optional</span>
                  </label>
                  <SelectDropdown
                    value={season}
                    onChange={(value) => setSeason(value as Season)}
                    options={SEASON_OPTIONS.map((option) => ({ value: option, label: option }))}
                    ariaLabel="Season"
                    capitalizeOptions
                    className="w-full text-[12px]"
                  />
                </div>
              </div>

              <div className="border-t border-stone-100 pt-5 pane:hidden lg:block">
                <p className="text-[10px] tracking-[0.1em] text-stone-400">
                  {selectedPieces.length} piece{selectedPieces.length !== 1 ? 's' : ''} selected
                </p>
                <p className="mt-1 text-[9px] leading-4 text-stone-300">
                  Select a canvas piece to resize it or remove it with the × control.
                </p>
              </div>
            </div>

            {/* Save */}
            <div className="border-t border-stone-100 p-4 sm:p-5 lg:px-7">
              {error && <p className="mb-2 text-[10px] text-rose-500">{error}</p>}
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 bg-stone-800 py-3 text-[10px] uppercase tracking-[0.16em] text-white transition-colors hover:bg-stone-700 disabled:opacity-50"
              >
                {saving ? (
                  <span className="h-2.5 w-2.5 animate-spin rounded-full border border-white/30 border-t-white" />
                ) : (
                  <Save className="h-3 w-3" strokeWidth={1.5} />
                )}
                {existingOutfit ? 'Save Changes' : 'Save Look'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
