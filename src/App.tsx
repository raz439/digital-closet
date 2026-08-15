import { useState, useEffect } from 'react';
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
  getCategoryLabel,
  addLocalItem,
  updateLocalItem,
  deleteLocalItem,
  addLocalOutfit,
  deleteLocalOutfit,
} from './lib/supabase';
import { Navigation } from './components/Navigation';
import { FilterBar, Filters } from './components/FilterBar';
import { ClosetGrid } from './components/ClosetGrid';
import { UploadModal } from './components/UploadModal';
import { EditItemModal } from './components/EditItemModal';
import { ItemDetailsModal } from './components/ItemDetailsModal';
import { OutfitBuilder } from './components/OutfitBuilder';
import { OutfitsPage } from './components/OutfitsPage';

type View = 'closet' | 'outfits';

const DEFAULT_FILTERS: Filters = {
  category: 'all',
  color: '',
  style: 'all',
  season: 'all',
  search: '',
};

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
  const [editingItem, setEditingItem] = useState<ClothingItem | null>(null);
  const [detailsItem, setDetailsItem] = useState<ClothingItem | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    // Load items from localStorage
    setLoadingItems(true);
    try {
      const storedItems = getLocalItems();
      setItems(storedItems);
    } catch (error) {
      console.error('Error loading items:', error);
      setItems([]);
    } finally {
      setLoadingItems(false);
    }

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
  }, []);

  useEffect(() => {
    if (!loadingItems) {
      saveLocalItems(items);
    }
  }, [items, loadingItems]);

  const filteredItems = items.filter((item) => {
    if (favoritesOnly && !item.favorite) return false;
    const itemCategory = normalizeCategory(item.category);
    if (filters.category !== 'all' && itemCategory !== normalizeCategory(filters.category)) return false;
    if (filters.color) {
      const itemColors = item.colors && item.colors.length > 0 ? item.colors : (item.color ? [item.color] : []);
      if (!itemColors.includes(filters.color)) return false;
    }
    if (filters.style !== 'all') {
      const itemStyles = Array.isArray(item.style) ? item.style : [item.style];
      if (!itemStyles.includes(filters.style)) return false;
    }
    if (filters.season !== 'all') {
      const itemSeasons = (Array.isArray(item.season) ? item.season : [item.season]).map((season) =>
        season.toLowerCase()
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
    try {
      const newItem = addLocalItem(item);
      setItems((prev) => [newItem, ...prev]);
    } catch (error) {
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

  const handleDelete = (id: string) => {
    try {
      deleteLocalItem(id);
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch (error) {
      console.error('Error deleting item:', error);
    }
  };

  const handleEditItem = (item: ClothingItem) => {
    setEditingItem(item);
  };

  const handleSaveEditedItem = (updatedItem: ClothingItem) => {
    try {
      updateLocalItem(updatedItem.id, updatedItem);
      setItems((prev) => prev.map((i) => (i.id === updatedItem.id ? updatedItem : i)));
      setEditingItem(null);
    } catch (error) {
      console.error('Error updating item:', error);
    }
  };

  const handleSaveOutfit = async (name: string, occasion: Occasion, season: Season, itemIds: string[]) => {
    try {
      const newOutfit = addLocalOutfit(name, occasion, season, itemIds);
      setOutfits((prev) => [newOutfit, ...prev]);
    } catch (error) {
      console.error('Error saving outfit:', error);
      throw error;
    }
  };

  const handleDeleteOutfit = (id: string) => {
    try {
      deleteLocalOutfit(id);
      setOutfits((prev) => prev.filter((o) => o.id !== id));
    } catch (error) {
      console.error('Error deleting outfit:', error);
    }
  };

  const handleExportWardrobe = () => {
    const backup = {
      version: 1,
      exportedAt: new Date().toISOString(),
      items,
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
  };

  const handleImportWardrobe = async (file: File) => {
    try {
      if (!file.name.toLowerCase().endsWith('.json')) {
        throw new Error('The selected file is not a JSON file.');
      }
      const parsed: unknown = JSON.parse(await file.text());
      const importedItems = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && 'items' in parsed
          ? (parsed as { items: unknown }).items
          : null;

      if (
        !Array.isArray(importedItems) ||
        !importedItems.every(
          (item) =>
            item !== null &&
            typeof item === 'object' &&
            typeof (item as ClothingItem).id === 'string' &&
            typeof (item as ClothingItem).name === 'string' &&
            typeof (item as ClothingItem).category === 'string' &&
            typeof (item as ClothingItem).image_url === 'string'
        )
      ) {
        throw new Error('Invalid wardrobe backup structure.');
      }

      if (!window.confirm('Importing this backup will replace your current wardrobe. Continue?')) return;

      const normalizedItems = (importedItems as ClothingItem[]).map((item) => ({
        ...item,
        category: normalizeCategory(item.category),
        fit: normalizeFit(item.fit),
      }));
      saveLocalItems(normalizedItems);
      setItems(normalizedItems);
      window.alert('Wardrobe imported successfully.');
    } catch (error) {
      console.error('Error importing wardrobe:', error);
      window.alert('Could not import this wardrobe backup. Please choose a valid JSON backup file.');
    }
  };

  const activeCount = [
    filters.category !== 'all',
    !!filters.color,
    filters.style !== 'all',
    filters.season !== 'all',
    !!filters.search,
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-white">
      <Navigation
        activeView={view}
        onViewChange={setView}
        onUploadClick={() => setShowUpload(true)}
        onExportClick={handleExportWardrobe}
        onImportClick={handleImportWardrobe}
      />

      <main className="max-w-6xl mx-auto px-6 pt-24 pb-16">
        {/* Page header */}
        <div className="mb-8">
          {view === 'closet' ? (
            <div className="flex items-end justify-between">
              <div>
                <h1 className="text-2xl font-light text-stone-800 tracking-wide mb-1">My Pieces</h1>
                <p className="text-[10px] text-stone-400 tracking-[0.14em] uppercase">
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
                      className="ml-2 text-stone-500 underline underline-offset-2 hover:text-stone-700 transition-colors"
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
            <div>
              <h1 className="text-2xl font-light text-stone-800 tracking-wide mb-1">My Looks</h1>
              <p className="text-[10px] text-stone-400 tracking-[0.14em] uppercase">
                {loadingOutfits
                  ? 'Loading...'
                  : `${outfits.length} look${outfits.length !== 1 ? 's' : ''} saved`}
              </p>
            </div>
          )}
        </div>

        {/* Closet view */}
        {view === 'closet' && (
          <>
            <div className="mb-8 pb-6 border-b border-stone-100">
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
            onBuildOutfit={() => setShowBuilder(true)}
            onDeleteOutfit={handleDeleteOutfit}
            onSaveOutfitFromItems={async (outfitItems, name, occasion, season) => {
              const itemIds = outfitItems.map((i) => i.id);
              handleSaveOutfit(name, occasion as Occasion, season, itemIds);
            }}
          />
        )}
      </main>

      {/* Modals */}
      {showUpload && (
        <UploadModal
          onClose={() => setShowUpload(false)}
          onSave={handleAddItem}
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
        />
      )}

      {pendingDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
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
          allItems={items}
          onSave={handleSaveOutfit}
          onClose={() => setShowBuilder(false)}
        />
      )}
    </div>
  );
}
