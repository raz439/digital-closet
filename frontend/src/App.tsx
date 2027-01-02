import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ClothingItem,
  Outfit,
  Occasion,
  Season,
  getLocalItems,
  getBrowserLookImageReferences,
  normalizeCategory,
  normalizeItemTaxonomy,
  cleanupWardrobeItems,
} from './lib/wardrobe';
import { Navigation, type View } from './components/Navigation';
import { FilterBar } from './components/FilterBar';
import { PhoneClosetBar } from './components/PhoneClosetBar';
import { AdminPage } from './components/AdminPage';
import { ClosetGrid } from './components/ClosetGrid';
import { UploadModal } from './components/UploadModal';
import { PhotoReviewModal } from './components/PhotoReviewModal';
import { PhotoStatus } from './components/PhotoStatus';
import { EditItemModal } from './components/EditItemModal';
import { ItemDetailsModal } from './components/ItemDetailsModal';
import { OutfitReminder } from './components/OutfitReminder';
import { TasteQuizModal } from './components/TasteQuizModal';
import { StylistPage } from './components/StylistPage';
import { StyleWithAIModal } from './components/StyleWithAIModal';
import { SettingsPage } from './components/SettingsPage';
import { WeatherCard } from './components/WeatherCard';
import { OutfitBuilder } from './components/OutfitBuilder';
import { OutfitsPage } from './components/OutfitsPage';
import { cleanupOrphanedImages, getImageId, saveImages } from './lib/imageStorage';
import { getDefaultOutfitLayout, type OutfitCanvasLayout } from './lib/outfitLayout';
import {
  createItem,
  deleteItem,
  fetchItems,
  setArchived,
  setFavorite,
  updateItem,
} from './lib/closetApi';
import {
  createOutfit,
  deleteOutfit,
  fetchOutfits,
  type OutfitInput,
  updateOutfit,
} from './lib/outfitsApi';
import { ApiError } from './lib/api';
import { DEFAULT_FILTERS, type Filters, type SortOrder } from './lib/closetFilters';
import { useIsPhone } from './lib/useIsPhone';
import { useAuth, useWears } from './lib/auth';
import { categoryLabelFor } from './lib/wears';
import type { Exchange } from './lib/stylist';
import { clearHash, useHash } from './lib/useHash';
import { usePhotoDrafts } from './lib/usePhotoDrafts';
import { createWardrobeBackup } from './lib/wardrobeBackup';

const LINK_REFRESH_MS = 30 * 60 * 1000;

/**
 * Delete browser-stored images that nothing uses any more. The closet and looks
 * now come from the backend, but the older wardrobe and looks saved only in this
 * browser keep their images until they can be imported, so cleanup keeps them.
 */
async function cleanupBrowserImages(items: ClothingItem[]): Promise<void> {
  try {
    await cleanupOrphanedImages([...items, ...getLocalItems()], getBrowserLookImageReferences());
  } catch (error) {
    // If the old browser data cannot be read, delete nothing.
    console.error('Error cleaning up browser images:', error);
  }
}

/** The look builder's pieces in order, each with its canvas place or a default one. */
function toOutfitInput(
  items: ClothingItem[],
  name: string,
  occasion: Occasion,
  season: Season,
  itemIds: string[],
  layouts: Record<string, OutfitCanvasLayout>,
): OutfitInput {
  const categoryCounts = new Map<string, number>();
  const pieces = itemIds.map((itemId) => {
    const item = items.find((candidate) => candidate.id === itemId);
    if (!item) {
      throw new Error(
        'A selected wardrobe item is no longer available. Please reopen the look builder.',
      );
    }
    const category = normalizeCategory(item.category);
    const categoryIndex = categoryCounts.get(category) ?? 0;
    categoryCounts.set(category, categoryIndex + 1);
    return { itemId, layout: layouts[itemId] ?? getDefaultOutfitLayout(item, categoryIndex) };
  });
  return { name, occasion, season, pieces };
}

/** "Look N" for a look saved without a name, one after the highest N in use. */
function nextLookName(outfits: Outfit[]): string {
  const numbers = outfits.map(({ name }) => Number(/^Look (\d+)$/.exec(name)?.[1] ?? 0));
  return `Look ${Math.max(0, ...numbers) + 1}`;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError || error instanceof Error ? error.message : 'Unknown error.';
}

export default function App() {
  const { state: auth } = useAuth();
  const wears = useWears();
  const isAdmin = auth.status === 'signed-in' && auth.user.is_superuser;
  const [mainView, setView] = useState<View>('closet');
  // The admin panel keeps its place in the address; the other views do not.
  const hash = useHash();
  const view = isAdmin && hash.split('/')[0] === 'admin' ? 'admin' : mainView;
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [loadingOutfits, setLoadingOutfits] = useState(true);
  const [outfitsError, setOutfitsError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [showTasteQuiz, setShowTasteQuiz] = useState(
    auth.status === 'signed-in' && Boolean(auth.newAccount),
  );
  // Opens Looks on the My Style tab; null opens it on the saved looks.
  const [styleStart, setStyleStart] = useState<'style' | 'loved' | null>(null);
  const [conversation, setConversation] = useState<Exchange[]>([]);
  const [todaySaved, setTodaySaved] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [showPhotoReview, setShowPhotoReview] = useState(false);
  const photoDrafts = usePhotoDrafts((item) =>
    setItems((prev) => [item, ...prev.filter((candidate) => candidate.id !== item.id)]),
  );
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderInitialItemId, setBuilderInitialItemId] = useState<string | null>(null);
  const [builderInitialItemIds, setBuilderInitialItemIds] = useState<string[]>([]);
  const [builderInitialLayouts, setBuilderInitialLayouts] = useState<
    Record<string, OutfitCanvasLayout>
  >({});
  const [editingOutfit, setEditingOutfit] = useState<Outfit | null>(null);
  const [editingItem, setEditingItem] = useState<ClothingItem | null>(null);
  const [detailsItem, setDetailsItem] = useState<ClothingItem | null>(null);
  const [styleWithAIItem, setStyleWithAIItem] = useState<ClothingItem | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const phone = useIsPhone();
  const pageContentRef = useRef<HTMLDivElement>(null);
  const foregroundModalOpen =
    showTasteQuiz ||
    showUpload ||
    showPhotoReview ||
    Boolean(editingItem) ||
    Boolean(detailsItem) ||
    Boolean(styleWithAIItem) ||
    Boolean(pendingDeleteId) ||
    showBuilder;

  useEffect(() => {
    const pageContent = pageContentRef.current;
    if (!pageContent) return;
    pageContent.inert = foregroundModalOpen;
    return () => {
      pageContent.inert = false;
    };
  }, [foregroundModalOpen]);

  useEffect(() => {
    let active = true;

    const loadItems = async () => {
      setLoadingItems(true);
      try {
        const loadedItems = await fetchItems();
        if (active) setItems(loadedItems);
      } catch (error) {
        console.error('Error loading items:', error);
        if (active) setItemsError(`Could not load your closet: ${errorMessage(error)}`);
      } finally {
        if (active) setLoadingItems(false);
      }
    };

    const loadOutfits = async () => {
      setLoadingOutfits(true);
      try {
        const loadedOutfits = await fetchOutfits();
        if (active) setOutfits(loadedOutfits);
      } catch (error) {
        console.error('Error loading looks:', error);
        if (active) setOutfitsError(`Could not load your looks: ${errorMessage(error)}`);
      } finally {
        if (active) setLoadingOutfits(false);
      }
    };

    void loadItems();
    void loadOutfits();

    return () => {
      active = false;
    };
  }, []);

  // Photo links from the backend expire after one to two hours, so fetch the
  // closet again every half hour, and when the user returns to a stale tab.
  useEffect(() => {
    let lastFetch = Date.now();
    const refresh = async () => {
      lastFetch = Date.now();
      try {
        setItems(await fetchItems());
      } catch (error) {
        console.error('Error refreshing items:', error);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetch > LINK_REFRESH_MS) {
        void refresh();
      }
    };
    const timer = window.setInterval(() => void refresh(), LINK_REFRESH_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Looks and the calendar use all items; suggestions use only the active ones.
  const activeItems = useMemo(() => items.filter((item) => !item.archived), [items]);
  const showArchive = view === 'archive';
  const closetItems = showArchive ? items.filter((item) => item.archived) : activeItems;

  const pendingDeleteItem = items.find((item) => item.id === pendingDeleteId);
  const pendingDeleteLookCount = outfits.filter((outfit) =>
    outfit.outfit_items?.some((outfitItem) => outfitItem.clothing_item_id === pendingDeleteId),
  ).length;

  const filteredItems = closetItems.filter((item) => {
    if (favoritesOnly && !item.favorite) return false;
    const itemCategory = normalizeCategory(item.category);
    if (filters.category !== 'all' && itemCategory !== normalizeCategory(filters.category))
      return false;
    if (filters.type) {
      const view = normalizeItemTaxonomy(item);
      if (view.sub_category?.toLowerCase() !== filters.type.toLowerCase()) return false;
    }
    if (filters.color) {
      const itemColors =
        item.colors && item.colors.length > 0 ? item.colors : item.color ? [item.color] : [];
      if (!itemColors.includes(filters.color)) return false;
    }
    if (filters.style !== 'all') {
      const itemStyles = Array.isArray(item.style) ? item.style : [item.style];
      if (!itemStyles.includes(filters.style)) return false;
    }
    if (filters.season !== 'all') {
      const itemSeasons = (Array.isArray(item.season) ? item.season : [item.season]).map((season) =>
        season.toLowerCase(),
      );
      const selectedSeason = filters.season.toLowerCase();
      const matchesAllYear = selectedSeason !== 'all year' && itemSeasons.includes('all year');
      if (!itemSeasons.includes(selectedSeason) && !matchesAllYear) return false;
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      if (
        !item.name.toLowerCase().includes(q) &&
        !item.brand.toLowerCase().includes(q) &&
        !categoryLabelFor(wears, itemCategory).toLowerCase().includes(q)
      )
        return false;
    }
    return true;
  });
  // The closet is kept newest first.
  if (sortOrder === 'oldest') filteredItems.reverse();
  if (sortOrder === 'name') filteredItems.sort((a, b) => a.name.localeCompare(b.name));

  const handleAddItem = async (item: Omit<ClothingItem, 'id' | 'created_at'>) => {
    const newItem = await createItem(item);
    setItems((prev) => [newItem, ...prev]);
  };

  const handleToggleFavorite = async (id: string, current: boolean) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, favorite: !current } : i)));
    try {
      await setFavorite(id, !current);
    } catch (error) {
      console.error('Error toggling favorite:', error);
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, favorite: current } : i)));
      window.alert(`Could not update this piece: ${errorMessage(error)}`);
    }
  };

  const handleSetArchived = async (id: string, archived: boolean) => {
    const show = (value: boolean) =>
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, archived: value } : i)));
    show(archived);
    try {
      await setArchived(id, archived);
    } catch (error) {
      console.error('Error archiving item:', error);
      show(!archived);
      window.alert(`Could not update this piece: ${errorMessage(error)}`);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteItem(id);
      const remainingItems = items.filter((candidate) => candidate.id !== id);
      setItems(remainingItems);
      // The server removes the piece from every look it was in; the looks stay.
      setOutfits((prev) =>
        prev.map((outfit) => ({
          ...outfit,
          outfit_items: outfit.outfit_items?.filter(
            (outfitItem) => outfitItem.clothing_item_id !== id,
          ),
        })),
      );
      await cleanupBrowserImages(remainingItems);
    } catch (error) {
      console.error('Error deleting item:', error);
      window.alert(`Could not delete this piece: ${errorMessage(error)}`);
    }
  };

  const handleEditItem = (item: ClothingItem) => {
    setEditingItem(item);
  };

  const handleSaveEditedItem = async (updatedItem: ClothingItem) => {
    const persistedItem = await updateItem(updatedItem);
    setItems((prev) => prev.map((i) => (i.id === persistedItem.id ? persistedItem : i)));
    setEditingItem(null);
  };

  const handleSaveOutfit = async (
    name: string,
    occasion: Occasion,
    season: Season,
    itemIds: string[],
    layouts: Record<string, OutfitCanvasLayout> = {},
  ) => {
    const newOutfit = await createOutfit(
      toOutfitInput(
        items,
        name.trim() || nextLookName(outfits),
        occasion,
        season,
        itemIds,
        layouts,
      ),
    );
    setOutfits((prev) => [newOutfit, ...prev]);
  };

  /** Save a suggested look; its season comes from its pieces. */
  const saveSuggestedLook = async (
    outfitItems: ClothingItem[],
    name: string,
    layouts: Record<string, OutfitCanvasLayout>,
  ) => {
    const seasons = outfitItems.map(
      (item) => (Array.isArray(item.season) ? item.season[0] : item.season) || 'all year',
    );
    const season = seasons.includes('all year') ? 'all year' : (seasons[0] as Season);
    const itemIds = outfitItems.map((item) => item.id);
    await handleSaveOutfit(name, 'casual', season, itemIds, layouts);
  };

  const editSuggestedLook = (
    outfitItems: ClothingItem[],
    layouts: Record<string, OutfitCanvasLayout>,
  ) => {
    setEditingOutfit(null);
    setBuilderInitialItemId(null);
    setBuilderInitialItemIds(outfitItems.map((item) => item.id));
    setBuilderInitialLayouts(layouts);
    setShowBuilder(true);
  };

  const handleUpdateOutfit = async (
    outfitId: string,
    name: string,
    occasion: Occasion,
    season: Season,
    itemIds: string[],
    layouts: Record<string, OutfitCanvasLayout> = {},
  ) => {
    // Clearing the name keeps the current one; the backend requires a name.
    const currentName = outfits.find((outfit) => outfit.id === outfitId)?.name;
    const updatedOutfit = await updateOutfit(
      outfitId,
      toOutfitInput(
        items,
        name.trim() || currentName || nextLookName(outfits),
        occasion,
        season,
        itemIds,
        layouts,
      ),
    );
    setOutfits((prev) => prev.map((outfit) => (outfit.id === outfitId ? updatedOutfit : outfit)));
  };

  const handleDeleteOutfit = async (id: string) => {
    try {
      await deleteOutfit(id);
      setOutfits((prev) => prev.filter((outfit) => outfit.id !== id));
    } catch (error) {
      console.error('Error deleting look:', error);
      window.alert(`Could not delete this look: ${errorMessage(error)}`);
    }
  };

  const handleExportWardrobe = async () => {
    try {
      const { file, missingImages } = await createWardrobeBackup();
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      const date = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `digital-closet-backup-${date}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);

      if (missingImages.length > 0) {
        window.alert(
          `Backup exported, but without the images of: ${missingImages.join(', ')}. Try again to include them.`,
        );
      }
    } catch (error) {
      console.error('Error exporting wardrobe:', error);
      window.alert(`Could not export your closet: ${errorMessage(error)}`);
    }
  };

  const handleImportWardrobe = async (file: File) => {
    let restoredImagesDuringImport = false;
    const addedItems: ClothingItem[] = [];
    try {
      if (!file.name.toLowerCase().endsWith('.json')) {
        throw new Error('The selected file is not a JSON file.');
      }
      const parsed: unknown = JSON.parse(await file.text());
      let importedItems: unknown = null;
      let importedImages: Record<string, string> = {};
      let backupVersion: 0 | 1 | 2 = 0;

      if (Array.isArray(parsed)) {
        importedItems = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const backup = parsed as { version?: unknown; items?: unknown; images?: unknown };
        if (backup.version !== 1 && backup.version !== 2) {
          throw new Error('Unsupported wardrobe backup version.');
        }
        backupVersion = backup.version;
        importedItems = backup.items;

        if (backup.version === 2 && backup.images !== undefined) {
          if (!backup.images || typeof backup.images !== 'object' || Array.isArray(backup.images)) {
            throw new Error('Invalid images section in wardrobe backup.');
          }
          importedImages = backup.images as Record<string, string>;
        }
      }

      if (
        !Array.isArray(importedItems) ||
        !importedItems.every(
          (item) =>
            item !== null &&
            typeof item === 'object' &&
            typeof (item as ClothingItem).id === 'string' &&
            typeof (item as ClothingItem).name === 'string' &&
            typeof (item as ClothingItem).category === 'string' &&
            typeof (item as ClothingItem).image_url === 'string' &&
            ((item as ClothingItem).original_image_url === undefined ||
              typeof (item as ClothingItem).original_image_url === 'string') &&
            ((item as ClothingItem).high_quality_cutout_url === undefined ||
              typeof (item as ClothingItem).high_quality_cutout_url === 'string'),
        )
      ) {
        throw new Error('Invalid wardrobe backup structure.');
      }

      const requiredImageIds =
        backupVersion === 2
          ? [
              ...new Set(
                (importedItems as ClothingItem[])
                  .flatMap((item) => [
                    item.image_url,
                    item.original_image_url ?? '',
                    item.high_quality_cutout_url ?? '',
                  ])
                  .map((reference) => getImageId(reference))
                  .filter((id): id is string => Boolean(id)),
              ),
            ]
          : [];
      const imagesToRestore: Record<string, string> = {};
      const invalidImageIds: string[] = [];

      if (backupVersion === 2) {
        for (const [imageId, image] of Object.entries(importedImages)) {
          if (!imageId || typeof image !== 'string' || !image.startsWith('data:image/')) {
            invalidImageIds.push(imageId || '(empty image ID)');
          }
        }
      }

      for (const imageId of requiredImageIds) {
        const image = Object.prototype.hasOwnProperty.call(importedImages, imageId)
          ? importedImages[imageId]
          : undefined;
        if (typeof image !== 'string' || !image.startsWith('data:image/')) {
          if (!invalidImageIds.includes(imageId)) invalidImageIds.push(imageId);
        } else {
          imagesToRestore[imageId] = image;
        }
      }

      if (invalidImageIds.length > 0) {
        throw new Error(`Backup is missing valid image data for: ${invalidImageIds.join(', ')}`);
      }

      if (!window.confirm("Importing adds this backup's pieces to your closet. Continue?")) return;

      const normalizedItems = cleanupWardrobeItems(importedItems as ClothingItem[]).items;
      await saveImages(imagesToRestore);
      restoredImagesDuringImport = Object.keys(imagesToRestore).length > 0;
      // The server dates each piece when it is added, so add the oldest first to
      // keep the backup's order; addedItems stays newest first, like the closet.
      const oldestFirst = [...normalizedItems].sort((a, b) =>
        (a.created_at ?? '').localeCompare(b.created_at ?? ''),
      );
      for (const item of oldestFirst) {
        addedItems.unshift(await createItem(item));
      }
      setItems((prev) => [...addedItems, ...prev]);
      window.alert(
        `Imported ${addedItems.length} piece${addedItems.length === 1 ? '' : 's'} into your closet.`,
      );
    } catch (error) {
      if (addedItems.length > 0) setItems((prev) => [...addedItems, ...prev]);
      if (restoredImagesDuringImport) await cleanupBrowserImages([...items, ...addedItems]);
      console.error('Error importing wardrobe:', error);
      const imported = addedItems.length > 0 ? ` ${addedItems.length} pieces were imported.` : '';
      window.alert(`Could not import this wardrobe backup: ${errorMessage(error)}${imported}`);
    }
  };

  const changeView = (next: View) => {
    if (next === 'admin') {
      window.location.hash = 'admin';
      return;
    }
    if (window.location.hash) clearHash();
    setStyleStart(null);
    setView(next);
  };

  const openMyStyle = (start: 'style' | 'loved') => {
    changeView('outfits');
    setStyleStart(start);
  };

  const openPhotoReview = () => {
    // Image links in the drafts expire, so fetch fresh ones.
    void photoDrafts.refresh();
    setShowPhotoReview(true);
  };

  const activeCount = [
    filters.category !== 'all',
    !!filters.type,
    !!filters.color,
    filters.style !== 'all',
    filters.season !== 'all',
    !!filters.search,
  ].filter(Boolean).length;

  const phoneCloset = phone && (view === 'closet' || showArchive);
  const filterProps = {
    ownedTypes: closetItems.map((item) => item.sub_category),
    filters,
    onChange: setFilters,
    sort: sortOrder,
    onSortChange: setSortOrder,
  };
  const notices = (
    <>
      <PhotoStatus
        photoDrafts={photoDrafts}
        onOpen={openPhotoReview}
        inline={phoneCloset}
        raised={view === 'stylist' && conversation.length > 0}
      />
      {/* In the same place as the photos' status, so only one shows. */}
      {auth.status === 'signed-in' &&
        view !== 'stylist' &&
        !auth.newAccount &&
        !todaySaved &&
        photoDrafts.photos.length + photoDrafts.drafts.length === 0 && (
          <OutfitReminder
            userId={auth.user.id}
            onOpen={() => openMyStyle('style')}
            inline={phoneCloset}
          />
        )}
    </>
  );

  return (
    <div className="min-h-screen bg-white">
      <div ref={pageContentRef}>
        <Navigation activeView={view} onViewChange={changeView} onUploadClick={openPhotoReview} />

        <main
          className={`mx-auto max-w-6xl px-4 pb-24 sm:px-6 sm:pt-24 2xl:max-w-[86vw] ${phoneCloset ? '' : 'pt-[4.5rem]'}`}
        >
          {view === 'admin' && <AdminPage path={hash} />}

          {/* Page header */}
          {view !== 'admin' && view !== 'stylist' && !phoneCloset && (
            <div className="mb-8">
              {view === 'closet' || showArchive ? (
                <div className="flex items-end justify-between">
                  <div>
                    <h1 className="mb-1 text-2xl font-light tracking-wide text-stone-800">
                      {showArchive ? 'Archive' : 'My Pieces'}
                    </h1>
                    {itemsError && <p className="mb-1 text-[11px] text-red-700">{itemsError}</p>}
                    <p className="text-[10px] uppercase tracking-[0.14em] text-stone-400">
                      {loadingItems
                        ? 'Loading...'
                        : `${closetItems.length} piece${closetItems.length !== 1 ? 's' : ''}${
                            filteredItems.length !== closetItems.length
                              ? ` · ${filteredItems.length} shown`
                              : ''
                          }`}
                      {activeCount > 0 && (
                        <button
                          onClick={() => setFilters(DEFAULT_FILTERS)}
                          className="ml-2 text-stone-500 underline underline-offset-2 transition-colors hover:text-stone-700"
                        >
                          clear
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setFavoritesOnly((current) => !current)}
                        className={`ml-4 transition-colors ${
                          favoritesOnly ? 'text-stone-700' : 'text-stone-400 hover:text-stone-600'
                        }`}
                      >
                        ♡ Favorites
                      </button>
                    </p>
                  </div>
                </div>
              ) : view === 'settings' ? (
                <h1 className="text-2xl font-light tracking-wide text-stone-800">Settings</h1>
              ) : (
                <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:gap-8">
                  <div className="pt-1">
                    <h1 className="mb-1 text-2xl font-light tracking-wide text-stone-800">
                      My Looks
                    </h1>
                    {outfitsError && (
                      <p className="mb-1 text-[11px] text-red-700">{outfitsError}</p>
                    )}
                    <p className="text-[10px] uppercase tracking-[0.14em] text-stone-400">
                      {loadingOutfits
                        ? 'Loading...'
                        : `${outfits.length} look${outfits.length !== 1 ? 's' : ''} saved`}
                    </p>
                  </div>
                  <WeatherCard />
                </div>
              )}
            </div>
          )}

          {/* Closet view */}
          {(view === 'closet' || showArchive) && (
            <>
              {phoneCloset ? (
                <>
                  <PhoneClosetBar
                    {...filterProps}
                    title={showArchive ? 'Archive' : 'My Pieces'}
                    error={itemsError}
                    loading={loadingItems}
                    total={closetItems.length}
                    shown={filteredItems.length}
                    favoritesOnly={favoritesOnly}
                    onFavoritesOnlyChange={setFavoritesOnly}
                  />
                  {notices}
                  <div className="h-3" />
                </>
              ) : (
                <div className="mb-8 border-b border-stone-100 pb-6">
                  <FilterBar {...filterProps} />
                </div>
              )}
              <ClosetGrid
                items={filteredItems}
                loading={loadingItems}
                onToggleFavorite={handleToggleFavorite}
                onDelete={setPendingDeleteId}
                onViewDetails={setDetailsItem}
                onAddItem={openPhotoReview}
                onRestore={showArchive ? (id) => handleSetArchived(id, false) : undefined}
                hasActiveFilters={activeCount > 0 || favoritesOnly}
              />
            </>
          )}

          {view === 'settings' && (
            <SettingsPage
              onOpenTasteQuiz={() => setShowTasteQuiz(true)}
              onExport={handleExportWardrobe}
              onImport={handleImportWardrobe}
            />
          )}

          {view === 'stylist' && (
            <StylistPage
              items={activeItems}
              loading={loadingItems}
              outfits={outfits}
              conversation={conversation}
              onConversationChange={setConversation}
              onSaveLook={saveSuggestedLook}
              onDeleteLook={handleDeleteOutfit}
              onEditLook={editSuggestedLook}
            />
          )}

          {/* Outfits view */}
          {view === 'outfits' && (
            <OutfitsPage
              // A new key opens the page again on the asked tab, also when it is already open.
              key={styleStart}
              startAt={styleStart ?? undefined}
              onFindPieces={photoDrafts.upload}
              onTodaySaved={() => setTodaySaved(true)}
              outfits={outfits}
              allItems={items}
              loading={loadingOutfits}
              onBuildOutfit={() => {
                setEditingOutfit(null);
                setBuilderInitialItemId(null);
                setBuilderInitialItemIds([]);
                setBuilderInitialLayouts({});
                setShowBuilder(true);
              }}
              onEditOutfit={(outfit) => {
                setEditingOutfit(outfit);
                setBuilderInitialItemId(null);
                setBuilderInitialItemIds([]);
                setBuilderInitialLayouts({});
                setShowBuilder(true);
              }}
              onDeleteOutfit={handleDeleteOutfit}
            />
          )}
        </main>

        {!phoneCloset && notices}
      </div>

      {/* Modals */}
      {showTasteQuiz && (
        <TasteQuizModal
          onClose={() => setShowTasteQuiz(false)}
          onAddLooks={() => {
            setShowTasteQuiz(false);
            openMyStyle('loved');
          }}
        />
      )}

      {showUpload && <UploadModal onClose={() => setShowUpload(false)} onSave={handleAddItem} />}

      {showPhotoReview && (
        <PhotoReviewModal
          photoDrafts={photoDrafts}
          onClose={() => setShowPhotoReview(false)}
          onAddByHand={() => {
            setShowPhotoReview(false);
            setShowUpload(true);
          }}
        />
      )}

      {editingItem && (
        <EditItemModal
          item={editingItem}
          onClose={() => setEditingItem(null)}
          onSave={handleSaveEditedItem}
        />
      )}

      {detailsItem && (
        <ItemDetailsModal
          item={detailsItem}
          onClose={() => setDetailsItem(null)}
          onEdit={(item) => {
            setDetailsItem(null);
            handleEditItem(item);
          }}
          onDelete={(item) => {
            setDetailsItem(null);
            setPendingDeleteId(item.id);
          }}
          onRestore={(item) => {
            setDetailsItem(null);
            void handleSetArchived(item.id, false);
          }}
          onStyleWithAI={(item) => {
            setDetailsItem(null);
            setStyleWithAIItem(item);
          }}
          onStyle={(item) => {
            setDetailsItem(null);
            setEditingOutfit(null);
            setBuilderInitialItemId(item.id);
            setBuilderInitialItemIds([]);
            setBuilderInitialLayouts({});
            setView('outfits');
            setShowBuilder(true);
          }}
        />
      )}

      {styleWithAIItem && (
        <StyleWithAIModal
          anchorItem={styleWithAIItem}
          allItems={activeItems}
          onClose={() => setStyleWithAIItem(null)}
          onEditLook={(outfitItems, layouts) => {
            setStyleWithAIItem(null);
            setView('outfits');
            editSuggestedLook(outfitItems, layouts);
          }}
          onSaveLook={saveSuggestedLook}
        />
      )}

      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white p-7 shadow-2xl">
            <p className="text-[13px] text-stone-800">
              {pendingDeleteItem?.archived
                ? 'Are you sure you want to delete this item?'
                : 'Archive this item or delete it?'}
            </p>
            {!pendingDeleteItem?.archived && (
              <p className="mt-3 text-[12px] leading-relaxed text-stone-600">
                In the archive it stays in your looks, and you can restore it at any time.
              </p>
            )}
            <p className="mt-3 text-[12px] leading-relaxed text-stone-600">
              Deleting is permanent
              {pendingDeleteLookCount > 0 &&
                ` and removes it from ${pendingDeleteLookCount} saved look${pendingDeleteLookCount === 1 ? '' : 's'}`}
              .
            </p>
            <div className="mt-7 flex flex-col gap-2 sm:flex-row-reverse sm:items-center">
              {!pendingDeleteItem?.archived && (
                <button
                  type="button"
                  onClick={() => {
                    void handleSetArchived(pendingDeleteId, true);
                    setPendingDeleteId(null);
                  }}
                  className="whitespace-nowrap border border-stone-800 bg-stone-800 px-4 py-3 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 sm:py-2"
                >
                  Move to archive
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleDelete(pendingDeleteId);
                  setPendingDeleteId(null);
                }}
                className="whitespace-nowrap border border-rose-300 px-4 py-3 text-[10px] uppercase tracking-[0.14em] text-rose-700 transition-colors hover:border-rose-500 sm:py-2"
              >
                Delete for good
              </button>
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                className="px-4 py-3 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700 sm:mr-auto sm:py-2 sm:pl-0"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showBuilder && (
        <OutfitBuilder
          key={`${editingOutfit?.id ?? 'new-look'}-${builderInitialItemId ?? 'empty'}-${builderInitialItemIds.join('-')}`}
          allItems={items}
          existingOutfit={editingOutfit}
          initialItemId={builderInitialItemId}
          initialItemIds={builderInitialItemIds}
          initialLayouts={builderInitialLayouts}
          onSave={(name, occasion, season, itemIds, layouts) =>
            editingOutfit
              ? handleUpdateOutfit(editingOutfit.id, name, occasion, season, itemIds, layouts)
              : handleSaveOutfit(name, occasion, season, itemIds, layouts)
          }
          onClose={() => {
            setShowBuilder(false);
            setEditingOutfit(null);
            setBuilderInitialItemId(null);
            setBuilderInitialItemIds([]);
            setBuilderInitialLayouts({});
          }}
        />
      )}
    </div>
  );
}
