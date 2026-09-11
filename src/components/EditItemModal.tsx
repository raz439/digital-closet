import { useState, useRef } from 'react';
import { X, Upload, Check, Loader2, ImagePlus } from 'lucide-react';
import { ClothingItem, Category, Style, Season, getCategoryLabel, normalizeCategory, normalizeFit, normalizeHeelHeight, getTypeOptions, getValidSubCategory, STYLE_OPTIONS, FIT_OPTIONS, HEEL_HEIGHT_OPTIONS, COLOR_VALUES, getPatternOptions, getValidPattern, getItemLengthOptions, getValidItemLength, categoryHasFit, categoryHasSleeves, getSleeveOptions, getValidSleeveLength } from '../lib/supabase';
import { BrandAutocomplete } from './BrandAutocomplete';
import { useResolvedImageUrl } from '../lib/imageStorage';
import { compressUploadedImage, processToCatalogImage } from '../lib/imageProcessing';
import { removeImageBackgroundForItem } from '../lib/whiteBackgroundRemoval';
import { hasWhiteColor } from '../lib/lookImageRendering';

interface EditItemModalProps {
  item: ClothingItem;
  onClose: () => void;
  onSave: (updatedItem: ClothingItem) => Promise<void>;
}

const CATEGORY_OPTIONS: Category[] = ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats', 'shoes', 'bags', 'accessories'];
const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year'];
export function EditItemModal({ item, onClose, onSave }: EditItemModalProps) {
  const [form, setForm] = useState({
    name: item.name,
    category: normalizeCategory(item.category),
    image_url: item.image_url || '',
    brand: item.brand || '',
    notes: item.notes || '',
    favorite: item.favorite,
    sub_category: item.sub_category || '',
    colors: item.colors && item.colors.length > 0 ? item.colors : (item.color ? [item.color] : []),
    pattern: item.pattern || '',
    fit: normalizeFit(item.fit),
    sleeve_length: item.sleeve_length === 'long' ? 'long sleeve' : item.sleeve_length || '',
    item_length: item.item_length || '',
    heel_height: normalizeHeelHeight(item.heel_height),
    style: Array.isArray(item.style) ? item.style : item.style ? [item.style] : [] as Style[],
    season: Array.isArray(item.season) ? item.season : item.season ? [item.season] : [] as Season[],
  });

  const [saving, setSaving] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const patternOptions = getPatternOptions(form.category, form.sub_category);
  const patternValue = getValidPattern(form.category, form.sub_category, form.pattern);
  const itemLengthOptions = getItemLengthOptions(form.category, form.sub_category);
  const itemLengthValue = getValidItemLength(form.category, form.sub_category, form.item_length);
  const sleeveOptions = getSleeveOptions(form.category);
  const sleeveValue = getValidSleeveLength(form.category, form.sleeve_length);
  const resolvedImageUrl = useResolvedImageUrl(form.image_url);

  const handleColorToggle = (color: string) => {
    setForm((f) => {
      const newColors = f.colors.includes(color)
        ? f.colors.filter((c) => c !== color)
        : [...f.colors, color];
      return { ...f, colors: newColors };
    });
  };

  const handleStyleToggle = (style: Style) => {
    setForm((f) => {
      const newStyles = f.style.includes(style)
        ? f.style.filter((s) => s !== style)
        : [...f.style, style];
      return { ...f, style: newStyles };
    });
  };

  const handleSeasonToggle = (season: Season) => {
    setForm((f) => {
      const newSeasons = f.season.includes(season)
        ? f.season.filter((s) => s !== season)
        : [...f.season, season];
      return { ...f, season: newSeasons };
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessingImage(true);
    setError('');
    try {
      const compressedImage = await compressUploadedImage(file);
      let replacementImage = compressedImage;
      try {
        const { dataUrl: isolatedImage } = await removeImageBackgroundForItem(
          compressedImage,
          hasWhiteColor(form.colors, item.color)
        );
        const processedImage = await processToCatalogImage(isolatedImage);
        if (!processedImage.dataUrl.startsWith('data:image/png')) {
          throw new Error('Transparent image processing returned an unusable image.');
        }
        replacementImage = processedImage.dataUrl;
      } catch (backgroundError) {
        console.warn('Automatic background removal failed; using the compressed replacement image.', backgroundError);
      }
      setForm((current) => ({ ...current, image_url: replacementImage }));
    } catch (imageError) {
      console.error('Error preparing replacement image:', imageError);
      setError('Could not process this image. Please try another file.');
    } finally {
      setProcessingImage(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Give this piece a name.');
      return;
    }
    if (!form.category) {
      setError('Choose a category for this piece.');
      return;
    }
    if (!form.sub_category.trim()) {
      setError('Choose a type for this piece.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const updatedItem: ClothingItem = {
        ...item,
        name: form.name.trim(),
        category: normalizeCategory(form.category),
        color: form.colors[0] || '',
        style: form.style,
        season: form.season,
        image_url: form.image_url || item.image_url,
        brand: form.brand.trim(),
        notes: form.notes.trim(),
        favorite: form.favorite,
        sub_category: form.sub_category.trim() || undefined,
        colors: form.colors,
        pattern: patternValue || undefined,
        fit: categoryHasFit(form.category) ? form.fit || undefined : undefined,
        sleeve_length: categoryHasSleeves(form.category) ? sleeveValue || undefined : undefined,
        item_length: itemLengthOptions.length > 0 ? itemLengthValue || undefined : undefined,
        shoe_type: undefined,
        heel_height: form.category === 'shoes' ? form.heel_height || undefined : undefined,
        has_image: Boolean(form.image_url),
      };

      await onSave(updatedItem);
      onClose();
    } catch (err) {
      console.error('Error updating item:', err);
      setError('Failed to update item. Please try again.');
      setSaving(false);
    }
  };

  const hasImage = resolvedImageUrl.trim() !== '';

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="bg-white w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-stone-100 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-[11px] font-light tracking-[0.18em] uppercase text-stone-600">Edit Item</h2>
            <p className="text-[9px] text-stone-400 mt-0.5">Update the details for this piece</p>
          </div>
          <button
            onClick={onClose}
            className="text-stone-400 hover:text-stone-600 transition-colors"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Image */}
          <div>
            <div className="w-24 h-28 mx-auto bg-stone-50 border border-stone-100 overflow-hidden relative mb-2">
              {hasImage ? (
                <img src={resolvedImageUrl} alt={form.name} className="w-full h-full object-contain object-center" />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-stone-100">
                  <ImagePlus className="w-5 h-5 text-stone-300" strokeWidth={1.5} />
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!processingImage) fileInputRef.current?.click();
                }}
                disabled={processingImage}
                className="absolute inset-0 bg-stone-900/50 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
              >
                {processingImage ? (
                  <Loader2 className="w-5 h-5 animate-spin text-white" strokeWidth={1.5} />
                ) : (
                  <Upload className="w-5 h-5 text-white" strokeWidth={1.5} />
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                disabled={processingImage}
                onChange={handleImageUpload}
                className="hidden"
              />
            </div>
            <p className="text-[9px] text-stone-400 text-center">
              {processingImage ? 'Preparing transparent cutout…' : 'Click to change image'}
            </p>
          </div>

          {/* Name */}
          <div>
            <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g., White Linen Blouse"
              className="w-full text-[11px] text-stone-600 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1.5 focus:outline-none focus:border-stone-500"
              autoFocus
            />
          </div>

          {/* Category & Sub-category */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Category *</label>
              <select
                value={form.category}
                onChange={(e) => {
                  const category = e.target.value as Category;
                  setForm((f) => ({
                    ...f,
                    category,
                    sub_category: getValidSubCategory(category, f.sub_category),
                    pattern: getValidPattern(category, getValidSubCategory(category, f.sub_category), f.pattern),
                    fit: categoryHasFit(category) ? normalizeFit(f.fit) : '',
                    sleeve_length: categoryHasSleeves(category) ? getValidSleeveLength(category, f.sleeve_length) : '',
                    item_length: getValidItemLength(category, getValidSubCategory(category, f.sub_category), f.item_length),
                    heel_height: category === 'shoes' ? f.heel_height : '',
                  }));
                }}
                className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat} value={cat} className="capitalize">{getCategoryLabel(cat)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Type *</label>
              <select
                value={form.sub_category}
                onChange={(e) => {
                  const subCategory = e.target.value;
                  setForm((f) => ({
                    ...f,
                    sub_category: subCategory,
                    pattern: getValidPattern(f.category, subCategory, f.pattern),
                    item_length: getValidItemLength(f.category, subCategory, f.item_length),
                  }));
                }}
                className="w-full text-[11px] text-stone-600 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1.5 focus:outline-none focus:border-stone-500"
              >
                <option value="">Select type</option>
                {getTypeOptions(form.category).map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Brand & Image URL */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Brand</label>
              <BrandAutocomplete
                value={form.brand}
                onChange={(brand) => setForm((f) => ({ ...f, brand }))}
                placeholder="Optional"
                className="w-full text-[11px] text-stone-600 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1.5 focus:outline-none focus:border-stone-500"
              />
            </div>
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Image URL</label>
              <input
                type="url"
                value={form.image_url}
                onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                placeholder="https://..."
                className="w-full text-[11px] text-stone-600 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1.5 focus:outline-none focus:border-stone-500"
              />
            </div>
          </div>

          {/* Colors */}
          <div>
            <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-2">Colors</label>
            <div className="flex flex-wrap gap-2">
              {COLOR_VALUES.map((color) => {
                const isSelected = form.colors.includes(color);
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => handleColorToggle(color)}
                    className={`px-2.5 py-1 text-[10px] uppercase tracking-wide border transition-all ${
                      isSelected
                        ? 'bg-stone-800 text-white border-stone-800'
                        : 'text-stone-500 border-stone-200 hover:border-stone-400'
                    } capitalize`}
                  >
                    {color}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pattern & Fit */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Pattern</label>
              <select
                value={patternValue}
                onChange={(e) => setForm((f) => ({ ...f, pattern: e.target.value }))}
                className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
              >
                <option value="">Select pattern</option>
                {patternOptions.map((p) => (
                  <option key={p} value={p} className="capitalize">{p}</option>
                ))}
              </select>
            </div>
            {categoryHasFit(form.category) && <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Fit</label>
              <select
                value={form.fit}
                onChange={(e) => setForm((f) => ({ ...f, fit: e.target.value }))}
                className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
              >
                <option value="">Select fit</option>
                {FIT_OPTIONS.map((f) => (
                  <option key={f} value={f} className="capitalize">{f}</option>
                ))}
              </select>
            </div>}
          </div>

          {form.category === 'shoes' && (
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Heel Height</label>
              <select
                value={form.heel_height}
                onChange={(e) => setForm((f) => ({ ...f, heel_height: e.target.value }))}
                className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
              >
                <option value="">Select heel height</option>
                {HEEL_HEIGHT_OPTIONS.map((height) => (
                  <option key={height} value={height} className="capitalize">{height}</option>
                ))}
              </select>
            </div>
          )}

          {/* Sleeve Length & Item Length - Conditional */}
          <div className="grid grid-cols-2 gap-4">
            {categoryHasSleeves(form.category) && (
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Sleeve Length</label>
                <select
                  value={sleeveValue}
                  onChange={(e) => setForm((f) => ({ ...f, sleeve_length: e.target.value }))}
                  className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
                >
                  <option value="">Select sleeve length</option>
                  {sleeveOptions.map((s) => (
                    <option key={s} value={s} className="capitalize">{s}</option>
                  ))}
                </select>
              </div>
            )}
            {itemLengthOptions.length > 0 && (
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Length</label>
                <select
                  value={itemLengthValue}
                  onChange={(e) => setForm((f) => ({ ...f, item_length: e.target.value }))}
                  className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
                >
                  <option value="">Select length</option>
                  {itemLengthOptions.map((l) => (
                    <option key={l} value={l} className="capitalize">{l}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Style */}
          <div>
            <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-2">Style</label>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {STYLE_OPTIONS.map((s) => (
                <label key={s} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.style.includes(s)}
                    onChange={() => handleStyleToggle(s)}
                    className="w-3 h-3 border border-stone-200 bg-transparent cursor-pointer"
                  />
                  <span className="text-[11px] text-stone-600 capitalize">{s}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Season */}
          <div>
            <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-2">Season</label>
            <div className="space-y-1.5">
              {SEASON_OPTIONS.map((s) => (
                <label key={s} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.season.includes(s)}
                    onChange={() => handleSeasonToggle(s)}
                    className="w-3 h-3 border border-stone-200 bg-transparent cursor-pointer"
                  />
                  <span className="text-[11px] text-stone-600 capitalize">{s}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Notes</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="How does it fit? When do you wear it?"
              rows={2}
              className="w-full text-[11px] text-stone-600 placeholder-stone-300 border border-stone-100 bg-transparent px-3 py-2 focus:outline-none focus:border-stone-300 resize-none"
            />
          </div>

          {error && (
            <p className="text-[11px] text-rose-500 tracking-wide">{error}</p>
          )}

          {/* Actions */}
          <div className="flex justify-between pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={onClose}
              className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-4 py-2 hover:text-stone-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || processingImage}
              className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2 hover:bg-stone-700 transition-colors disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" strokeWidth={2} />
              ) : (
                <Check className="w-3 h-3" strokeWidth={2.5} />
              )}
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
