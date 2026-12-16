import { useState, useEffect, useRef } from 'react';
import {
  ClothingItem,
  Outfit,
  Occasion,
  Season,
  getLocalItems,
  getLocalOutfits,
  saveLocalItems,
  normalizeCategory,
  normalizeFit,
  normalizeTopsItem,
  normalizeBottomsItem,
  normalizeDressesItem,
  normalizeShoesItem,
  normalizeBagsItem,
  normalizeKnitwearItem,
  normalizeJacketsItem,
  getCategoryLabel,
  addLocalItem,
  updateLocalItem,
  deleteLocalItem,
  addLocalOutfit,
  updateLocalOutfit,
  deleteLocalOutfit,
} from './lib/wardrobe';
import { Navigation } from './components/Navigation';
import { FilterBar, Filters } from './components/FilterBar';
import { ClosetGrid } from './components/ClosetGrid';
import { UploadModal } from './components/UploadModal';
import { EditItemModal } from './components/EditItemModal';
import { ItemDetailsModal } from './components/ItemDetailsModal';
import { StyleWithAIModal } from './components/StyleWithAIModal';
import { WeatherCard } from './components/WeatherCard';
import { OutfitBuilder } from './components/OutfitBuilder';
import { OutfitsPage } from './components/OutfitsPage';
import {
  cleanupOrphanedImages,
  createImageReference,
  createLookSnapshotReference,
  deleteImage,
  getImage,
  getImageId,
  getLookSnapshotImageId,
  hasMigratableLegacyImages,
  migrateLegacyBase64Images,
  resolveImageDataForSnapshot,
  saveImage,
  saveImages,
} from './lib/imageStorage';
import type { OutfitCanvasLayout } from './lib/outfitLayout';

type View = 'closet' | 'outfits';

const DEFAULT_FILTERS: Filters = {
  category: 'all',
  type: '',
  color: '',
  style: 'all',
  season: 'all',
  search: '',
};

const IMAGE_MIGRATION_MARKER = 'wardrobe_image_migration_v1';
const IMAGE_CLEANUP_MARKER = 'wardrobe_image_cleanup_v1';

function getSavedLookImageReferences(outfits: Outfit[]): string[] {
  return outfits.flatMap((outfit) =>
    (outfit.outfit_items ?? []).flatMap((outfitItem) =>
      outfitItem.snapshot_image_ref ? [outfitItem.snapshot_image_ref] : [],
    ),
  );
}

function verifyLoadedItemsForImageCleanup(items: ClothingItem[]): void {
  const storedValue = localStorage.getItem('wardrobe_items');
  if (!storedValue) return;
  const parsed: unknown = JSON.parse(storedValue);
  if (!Array.isArray(parsed) || parsed.length !== items.length) {
    throw new Error('Wardrobe metadata could not be verified for safe image cleanup.');
  }
}

function getStoredOutfitsForImageCleanup(): Outfit[] {
  const storedValue = localStorage.getItem('wardrobe_outfits');
  if (!storedValue) return [];
  const parsed: unknown = JSON.parse(storedValue);
  if (!Array.isArray(parsed)) {
    throw new Error('Saved-look metadata could not be verified for safe image cleanup.');
  }
  return parsed as Outfit[];
}

export default function App() {
  const [view, setView] = useState<View>('closet');
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [loadingOutfits, setLoadingOutfits] = useState(true);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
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
  const pageContentRef = useRef<HTMLDivElement>(null);
  // Set when the wardrobe could not be loaded. Saving then would overwrite the
  // stored wardrobe with an empty list, so persistence stays off for the session.
  const itemsLoadFailedRef = useRef(false);
  const foregroundModalOpen =
    showUpload ||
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

    const loadAndMigrateItems = async () => {
      setLoadingItems(true);
      try {
        const storedItems = getLocalItems();
        const migrationComplete = localStorage.getItem(IMAGE_MIGRATION_MARKER) === 'complete';
        let loadedItems = storedItems;

        if (!migrationComplete || hasMigratableLegacyImages(storedItems)) {
          const result = await migrateLegacyBase64Images(storedItems);
          if (result.migratedCount > 0) saveLocalItems(result.items);
          loadedItems = result.items;

          if (result.failedCount === 0 && !hasMigratableLegacyImages(result.items)) {
            localStorage.setItem(IMAGE_MIGRATION_MARKER, 'complete');
          } else {
            localStorage.removeItem(IMAGE_MIGRATION_MARKER);
          }
        }

        if (localStorage.getItem(IMAGE_CLEANUP_MARKER) !== 'complete') {
          try {
            verifyLoadedItemsForImageCleanup(loadedItems);
            const storedOutfits = getStoredOutfitsForImageCleanup();
            const result = await cleanupOrphanedImages(
              loadedItems,
              getSavedLookImageReferences(storedOutfits),
            );
            localStorage.setItem(IMAGE_CLEANUP_MARKER, 'complete');
            if (import.meta.env.DEV) {
              console.info(
                `[image storage] One-time cleanup deleted ${result.deletedCount} orphaned image(s); kept ${result.keptCount}.`,
              );
            }
          } catch (cleanupError) {
            localStorage.removeItem(IMAGE_CLEANUP_MARKER);
            console.error('Could not complete one-time wardrobe image cleanup:', cleanupError);
          }
        }

        if (active) setItems(loadedItems);
      } catch (error) {
        console.error('Error loading or migrating items:', error);
        if (!active) return;
        try {
          // Show the stored wardrobe without the image migration.
          setItems(getLocalItems());
        } catch (fallbackError) {
          console.error('Error loading items without migration:', fallbackError);
          itemsLoadFailedRef.current = true;
          setItems([]);
        }
      } finally {
        if (active) setLoadingItems(false);
      }
    };

    void loadAndMigrateItems();

    // Load outfits from localStorage
    setLoadingOutfits(true);
    try {
      const storedOutfits = getLocalOutfits();
      setOutfits(storedOutfits);
    } catch (error) {
      console.error('Error loading outfits:', error);
      setOutfits([]);
    } finally {
      setLoadingOutfits(false);
    }

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loadingItems && !itemsLoadFailedRef.current) {
      try {
        saveLocalItems(items);
      } catch (error) {
        console.error('Error persisting wardrobe item state:', error);
      }
    }
  }, [items, loadingItems]);

  const filteredItems = items.filter((item) => {
    if (favoritesOnly && !item.favorite) return false;
    const itemCategory = normalizeCategory(item.category);
    if (filters.category !== 'all' && itemCategory !== normalizeCategory(filters.category))
      return false;
    if (filters.type) {
      const view = normalizeJacketsItem(
        normalizeKnitwearItem(
          normalizeBagsItem(
            normalizeShoesItem(normalizeDressesItem(normalizeBottomsItem(normalizeTopsItem(item)))),
          ),
        ),
      );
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
        !getCategoryLabel(itemCategory).toLowerCase().includes(q)
      )
        return false;
    }
    return true;
  });

  const handleAddItem = async (item: Omit<ClothingItem, 'id' | 'created_at'>) => {
    let imageId: string | null = null;
    let originalImageId: string | null = null;
    let highQualityCutoutId: string | null = null;
    try {
      let itemToSave = item;
      if (item.has_image && item.image_url.startsWith('data:image/')) {
        imageId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        await saveImage(imageId, item.image_url);
        itemToSave = { ...item, image_url: createImageReference(imageId) };
      }
      if (item.original_image_url?.startsWith('data:image/')) {
        originalImageId =
          crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        await saveImage(originalImageId, item.original_image_url);
        itemToSave = { ...itemToSave, original_image_url: createImageReference(originalImageId) };
      }
      if (item.high_quality_cutout_url?.startsWith('data:image/')) {
        highQualityCutoutId =
          crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        try {
          await saveImage(highQualityCutoutId, item.high_quality_cutout_url);
          itemToSave = {
            ...itemToSave,
            high_quality_cutout_url: createImageReference(highQualityCutoutId),
          };
        } catch (highQualityStorageError) {
          await deleteImage(highQualityCutoutId).catch(() => undefined);
          highQualityCutoutId = null;
          itemToSave = { ...itemToSave, high_quality_cutout_url: undefined };
          console.warn(
            'Could not store the high-quality cutout; using the catalog image.',
            highQualityStorageError,
          );
        }
      }

      const newItem = addLocalItem(itemToSave);
      setItems((prev) => [newItem, ...prev]);
    } catch (error) {
      if (imageId) await deleteImage(imageId).catch(() => undefined);
      if (originalImageId) await deleteImage(originalImageId).catch(() => undefined);
      if (highQualityCutoutId) await deleteImage(highQualityCutoutId).catch(() => undefined);
      await cleanupOrphanedImages(items, getSavedLookImageReferences(outfits)).catch(
        () => undefined,
      );
      console.error('Error adding item:', error);
      throw error;
    }
  };

  const handleToggleFavorite = (id: string, current: boolean) => {
    try {
      updateLocalItem(id, { favorite: !current });
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, favorite: !current } : i)));
    } catch (error) {
      console.error('Error toggling favorite:', error);
    }
  };

  const saveAndVerifyLookSnapshot = async (item: ClothingItem) => {
    const snapshotImageId = getLookSnapshotImageId(item.id);
    const imageData = await resolveImageDataForSnapshot(item.image_url);
    await saveImage(snapshotImageId, imageData);
    const verifiedImage = await getImage(snapshotImageId);
    if (!verifiedImage) throw new Error(`Could not verify the saved snapshot for ${item.name}.`);

    return {
      imageRef: createLookSnapshotReference(item.id),
      category: normalizeCategory(item.category),
    };
  };

  const handleDelete = async (id: string) => {
    try {
      const item = items.find((candidate) => candidate.id === id);
      if (!item) return;

      const isUsedBySavedLook = outfits.some((outfit) =>
        outfit.outfit_items?.some((outfitItem) => outfitItem.clothing_item_id === id),
      );
      if (isUsedBySavedLook) {
        try {
          await saveAndVerifyLookSnapshot(item);
        } catch (error) {
          console.error('Error preserving saved-look image before item deletion:', error);
          window.alert(
            'This item could not be deleted because its image could not be preserved for saved looks.',
          );
          return;
        }
      }

      if (!deleteLocalItem(id)) {
        throw new Error('The wardrobe item metadata could not be deleted.');
      }
      const remainingItems = items.filter((candidate) => candidate.id !== id);
      setItems(remainingItems);
      await cleanupOrphanedImages(remainingItems, getSavedLookImageReferences(outfits)).catch(
        (error) => console.error('Error cleaning up images after item deletion:', error),
      );
    } catch (error) {
      console.error('Error deleting item:', error);
    }
  };

  const handleEditItem = (item: ClothingItem) => {
    setEditingItem(item);
  };

  const handleSaveEditedItem = async (updatedItem: ClothingItem) => {
    let replacementImageId: string | null = null;
    let replacementOriginalImageId: string | null = null;
    let replacementHighQualityCutoutId: string | null = null;
    try {
      let itemToSave = updatedItem;
      if (updatedItem.has_image && updatedItem.image_url.startsWith('data:image/')) {
        replacementImageId =
          crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        await saveImage(replacementImageId, updatedItem.image_url);
        itemToSave = { ...updatedItem, image_url: createImageReference(replacementImageId) };
      }
      if (updatedItem.original_image_url?.startsWith('data:image/')) {
        replacementOriginalImageId =
          crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        await saveImage(replacementOriginalImageId, updatedItem.original_image_url);
        itemToSave = {
          ...itemToSave,
          original_image_url: createImageReference(replacementOriginalImageId),
        };
      }
      if (updatedItem.high_quality_cutout_url?.startsWith('data:image/')) {
        replacementHighQualityCutoutId =
          crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        try {
          await saveImage(replacementHighQualityCutoutId, updatedItem.high_quality_cutout_url);
          itemToSave = {
            ...itemToSave,
            high_quality_cutout_url: createImageReference(replacementHighQualityCutoutId),
          };
        } catch (highQualityStorageError) {
          await deleteImage(replacementHighQualityCutoutId).catch(() => undefined);
          replacementHighQualityCutoutId = null;
          itemToSave = { ...itemToSave, high_quality_cutout_url: undefined };
          console.warn(
            'Could not store the high-quality cutout; using the catalog image.',
            highQualityStorageError,
          );
        }
      }

      const persistedItem = updateLocalItem(itemToSave.id, itemToSave);
      if (!persistedItem) throw new Error('The wardrobe item metadata could not be updated.');
      setItems((prev) => prev.map((i) => (i.id === persistedItem.id ? persistedItem : i)));
      setEditingItem(null);

      const persistedItems = items.map((item) =>
        item.id === persistedItem.id ? persistedItem : item,
      );
      await cleanupOrphanedImages(persistedItems, getSavedLookImageReferences(outfits)).catch(
        (error) => console.error('Error cleaning up images after item replacement:', error),
      );
    } catch (error) {
      if (replacementImageId) await deleteImage(replacementImageId).catch(() => undefined);
      if (replacementOriginalImageId)
        await deleteImage(replacementOriginalImageId).catch(() => undefined);
      if (replacementHighQualityCutoutId)
        await deleteImage(replacementHighQualityCutoutId).catch(() => undefined);
      await cleanupOrphanedImages(items, getSavedLookImageReferences(outfits)).catch(
        () => undefined,
      );
      console.error('Error updating item:', error);
      throw error;
    }
  };

  const handleSaveOutfit = async (
    name: string,
    occasion: Occasion,
    season: Season,
    itemIds: string[],
    layouts: Record<string, OutfitCanvasLayout> = {},
  ) => {
    try {
      const snapshots: Record<string, Awaited<ReturnType<typeof saveAndVerifyLookSnapshot>>> = {};
      for (const itemId of itemIds) {
        const item = items.find((candidate) => candidate.id === itemId);
        if (!item)
          throw new Error(
            'A selected wardrobe item is no longer available. Please reopen the look builder.',
          );
        try {
          snapshots[itemId] = await saveAndVerifyLookSnapshot(item);
        } catch (error) {
          console.error(`Error protecting image for ${item.name}:`, error);
          throw new Error(
            `Could not save this look because ${item.name}'s image could not be preserved.`,
          );
        }
      }

      const newOutfit = addLocalOutfit(name, occasion, season, itemIds, layouts, snapshots);
      setOutfits((prev) => [newOutfit, ...prev]);
    } catch (error) {
      await cleanupOrphanedImages(items, getSavedLookImageReferences(outfits)).catch(
        (cleanupError) =>
          console.error('Error cleaning up images after failed look save:', cleanupError),
      );
      console.error('Error saving outfit:', error);
      throw error;
    }
  };

  const handleUpdateOutfit = async (
    outfitId: string,
    name: string,
    occasion: Occasion,
    season: Season,
    itemIds: string[],
    layouts: Record<string, OutfitCanvasLayout> = {},
  ) => {
    try {
      const existingOutfit = outfits.find((outfit) => outfit.id === outfitId);
      if (!existingOutfit) throw new Error('This saved look is no longer available.');

      const existingItems = new Map(
        (existingOutfit.outfit_items ?? []).map((outfitItem) => [
          outfitItem.clothing_item_id,
          outfitItem,
        ]),
      );
      const snapshots: Record<string, Awaited<ReturnType<typeof saveAndVerifyLookSnapshot>>> = {};

      for (const itemId of itemIds) {
        const liveItem = items.find((candidate) => candidate.id === itemId);
        if (liveItem) {
          try {
            snapshots[itemId] = await saveAndVerifyLookSnapshot(liveItem);
          } catch (error) {
            console.error(`Error protecting image for ${liveItem.name}:`, error);
            throw new Error(
              `Could not save changes because ${liveItem.name}'s image could not be preserved.`,
            );
          }
          continue;
        }

        const previous = existingItems.get(itemId);
        if (!previous?.snapshot_image_ref || !previous.snapshot_category) {
          throw new Error(
            'A deleted piece no longer has a usable saved image. Remove it before saving changes.',
          );
        }
        const snapshotImageId = getImageId(previous.snapshot_image_ref);
        if (!snapshotImageId || !(await getImage(snapshotImageId))) {
          throw new Error(
            "A deleted piece's saved image is unavailable. Remove it before saving changes.",
          );
        }
        snapshots[itemId] = {
          imageRef: previous.snapshot_image_ref,
          category: normalizeCategory(previous.snapshot_category),
        };
      }

      const updatedOutfit = updateLocalOutfit(
        outfitId,
        name,
        occasion,
        season,
        itemIds,
        layouts,
        snapshots,
      );
      if (!updatedOutfit) throw new Error('This saved look could not be updated.');
      const updatedOutfits = outfits.map((outfit) =>
        outfit.id === outfitId ? updatedOutfit : outfit,
      );
      setOutfits(updatedOutfits);
      await cleanupOrphanedImages(items, getSavedLookImageReferences(updatedOutfits)).catch(
        (error) => console.error('Error cleaning up images after updating look:', error),
      );
    } catch (error) {
      await cleanupOrphanedImages(items, getSavedLookImageReferences(outfits)).catch(
        (cleanupError) =>
          console.error('Error cleaning up images after failed look update:', cleanupError),
      );
      throw error;
    }
  };

  const handleDeleteOutfit = async (id: string) => {
    try {
      if (!deleteLocalOutfit(id)) throw new Error('The saved look metadata could not be deleted.');
      const remainingOutfits = outfits.filter((outfit) => outfit.id !== id);
      setOutfits(remainingOutfits);
      await cleanupOrphanedImages(items, getSavedLookImageReferences(remainingOutfits));
    } catch (error) {
      console.error('Error deleting outfit:', error);
    }
  };

  const handleExportWardrobe = async () => {
    const images: Record<string, string> = {};
    const missingImageIds: string[] = [];
    const imageIds = [
      ...new Set(
        items
          .flatMap((item) => [
            item.image_url,
            item.original_image_url ?? '',
            item.high_quality_cutout_url ?? '',
          ])
          .map((reference) => getImageId(reference))
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    await Promise.all(
      imageIds.map(async (imageId) => {
        try {
          const image = await getImage(imageId);
          if (image?.startsWith('data:image/')) images[imageId] = image;
          else missingImageIds.push(imageId);
        } catch (error) {
          console.error(`Error exporting image ${imageId}:`, error);
          missingImageIds.push(imageId);
        }
      }),
    );

    const backup = {
      version: 2,
      exportedAt: new Date().toISOString(),
      items,
      images,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `digital-closet-backup-${date}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);

    if (missingImageIds.length > 0) {
      window.alert(
        `Backup exported, but ${missingImageIds.length} IndexedDB image${missingImageIds.length === 1 ? '' : 's'} could not be included: ${missingImageIds.join(', ')}`,
      );
    }
  };

  const handleImportWardrobe = async (file: File) => {
    let restoredImagesDuringImport = false;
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

      if (!window.confirm('Importing this backup will replace your current wardrobe. Continue?'))
        return;

      const normalizedItems = (importedItems as ClothingItem[]).map((item) =>
        normalizeJacketsItem(
          normalizeKnitwearItem(
            normalizeBagsItem(
              normalizeShoesItem(
                normalizeDressesItem(
                  normalizeBottomsItem({
                    ...item,
                    category: normalizeCategory(item.category),
                    fit: [
                      'bottoms',
                      'dresses',
                      'shoes',
                      'bags',
                      'knitwear',
                      'jackets-coats',
                    ].includes(normalizeCategory(item.category))
                      ? item.fit
                      : normalizeFit(item.fit),
                  }),
                ),
              ),
            ),
          ),
        ),
      );
      await saveImages(imagesToRestore);
      restoredImagesDuringImport = Object.keys(imagesToRestore).length > 0;
      saveLocalItems(normalizedItems);
      setItems(normalizedItems);
      try {
        const cleanupResult = await cleanupOrphanedImages(
          normalizedItems,
          getSavedLookImageReferences(outfits),
        );
        if (import.meta.env.DEV) {
          console.info(
            `[image storage] Post-import cleanup deleted ${cleanupResult.deletedCount} orphaned image(s); kept ${cleanupResult.keptCount}.`,
          );
        }
      } catch (cleanupError) {
        console.error(
          'Wardrobe imported, but orphaned image cleanup could not finish:',
          cleanupError,
        );
      }
      window.alert('Wardrobe imported successfully.');
    } catch (error) {
      if (restoredImagesDuringImport) {
        await cleanupOrphanedImages(
          getLocalItems(),
          getSavedLookImageReferences(getStoredOutfitsForImageCleanup()),
        ).catch((cleanupError) =>
          console.error('Error cleaning up images after failed import:', cleanupError),
        );
      }
      console.error('Error importing wardrobe:', error);
      const message = error instanceof Error ? error.message : 'Unknown import error.';
      window.alert(`Could not import this wardrobe backup: ${message}`);
    }
  };

  const activeCount = [
    filters.category !== 'all',
    !!filters.type,
    !!filters.color,
    filters.style !== 'all',
    filters.season !== 'all',
    !!filters.search,
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-white">
      <div ref={pageContentRef}>
        <Navigation
          activeView={view}
          onViewChange={setView}
          onUploadClick={() => setShowUpload(true)}
          onExportClick={handleExportWardrobe}
          onImportClick={handleImportWardrobe}
        />

        <main className="mx-auto max-w-6xl px-6 pb-16 pt-24">
          {/* Page header */}
          <div className="mb-8">
            {view === 'closet' ? (
              <div className="flex items-end justify-between">
                <div>
                  <h1 className="mb-1 text-2xl font-light tracking-wide text-stone-800">
                    My Pieces
                  </h1>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-stone-400">
                    {loadingItems
                      ? 'Loading...'
                      : `${items.length} piece${items.length !== 1 ? 's' : ''}${
                          filteredItems.length !== items.length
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
            ) : (
              <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:gap-8">
                <div className="pt-1">
                  <h1 className="mb-1 text-2xl font-light tracking-wide text-stone-800">
                    My Looks
                  </h1>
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

          {/* Closet view */}
          {view === 'closet' && (
            <>
              <div className="mb-8 border-b border-stone-100 pb-6">
                <FilterBar filters={filters} onChange={setFilters} />
              </div>
              <ClosetGrid
                items={filteredItems}
                loading={loadingItems}
                onToggleFavorite={handleToggleFavorite}
                onDelete={setPendingDeleteId}
                onViewDetails={setDetailsItem}
                onAddItem={() => setShowUpload(true)}
                hasActiveFilters={activeCount > 0}
              />
            </>
          )}

          {/* Outfits view */}
          {view === 'outfits' && (
            <OutfitsPage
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
              onEditRecommendation={(outfitItems, layouts) => {
                setEditingOutfit(null);
                setBuilderInitialItemId(null);
                setBuilderInitialItemIds(outfitItems.map((item) => item.id));
                setBuilderInitialLayouts(layouts);
                setShowBuilder(true);
              }}
              onDeleteOutfit={handleDeleteOutfit}
              onSaveOutfitFromItems={async (outfitItems, name, occasion, season, layouts) => {
                const itemIds = outfitItems.map((i) => i.id);
                await handleSaveOutfit(name, occasion as Occasion, season, itemIds, layouts);
              }}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {showUpload && <UploadModal onClose={() => setShowUpload(false)} onSave={handleAddItem} />}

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
          allItems={items}
          onClose={() => setStyleWithAIItem(null)}
          onEditLook={(outfitItems, layouts) => {
            setStyleWithAIItem(null);
            setEditingOutfit(null);
            setBuilderInitialItemId(null);
            setBuilderInitialItemIds(outfitItems.map((item) => item.id));
            setBuilderInitialLayouts(layouts);
            setView('outfits');
            setShowBuilder(true);
          }}
          onSaveLook={async (outfitItems, name, layouts) => {
            const seasons = outfitItems.map((item) => {
              if (Array.isArray(item.season)) return item.season[0] || 'all year';
              return item.season || 'all year';
            });
            const season: Season = seasons.includes('all year')
              ? 'all year'
              : (seasons[0] as Season) || 'all year';
            await handleSaveOutfit(
              name,
              'casual',
              season,
              outfitItems.map((item) => item.id),
              layouts,
            );
          }}
        />
      )}

      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white p-7 shadow-2xl">
            <p className="text-[12px] leading-relaxed text-stone-600">
              Are you sure you want to delete this item?
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDelete(pendingDeleteId);
                  setPendingDeleteId(null);
                }}
                className="bg-stone-800 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700"
              >
                Delete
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
