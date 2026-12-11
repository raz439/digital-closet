import { JacketsAttributeFields } from './JacketsAttributeFields';
import { useState, useRef } from 'react';
import { X, Upload, Check, Loader2, ImagePlus } from 'lucide-react';
import {
  ClothingItem,
  Category,
  Style,
  Season,
  getCategoryLabel,
  normalizeTopsItem,
  normalizeBottomsItem,
  normalizeDressesItem,
  normalizeShoesItem,
  normalizeBagsItem,
  normalizeKnitwearItem,
  normalizeJacketsItem,
  normalizeCategory,
  normalizeFit,
  normalizeHeelHeight,
  getTypeOptions,
  getValidSubCategory,
  STYLE_OPTIONS,
  getFitOptions,
  getValidFit,
  getValidShoulderNeckStyle,
  getValidTextureMaterials,
  getValidRise,
  getValidHeelHeight,
  getBagSizeOptions,
  getValidBootLength,
  getValidBagSize,
  COLOR_OPTIONS,
  getPatternOptions,
  getValidPattern,
  getItemLengthOptions,
  getValidItemLength,
  categoryHasFit,
  itemTypeHasSleeveLength,
  getSleeveOptions,
  getValidSleeveLength,
} from '../lib/supabase';
import { KnitwearAttributeFields } from './KnitwearAttributeFields';
import { ShoeAttributeFields } from './ShoeAttributeFields';
import { DressAttributeFields } from './DressAttributeFields';
import { BottomAttributeFields } from './BottomAttributeFields';
import { TopAttributeFields } from './TopAttributeFields';
import { BrandAutocomplete } from './BrandAutocomplete';
import { useResolvedImageUrl } from '../lib/imageStorage';
import { compressUploadedImage, resizeImageToMaxDimension } from '../lib/imageProcessing';
import { BackgroundRemovalMode, removeImageBackgroundByMode } from '../lib/whiteBackgroundRemoval';
import { SelectDropdown } from './SelectDropdown';
import { predictColors } from '../lib/colorPrediction';

interface EditItemModalProps {
  item: ClothingItem;
  onClose: () => void;
  onSave: (updatedItem: ClothingItem) => Promise<void>;
}

const CATEGORY_OPTIONS: Category[] = [
  'tops',
  'bottoms',
  'dresses',
  'knitwear',
  'jackets-coats',
  'shoes',
  'bags',
  'accessories',
];
const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year'];

const readUploadedFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Could not read the original uploaded image.'));
    reader.onerror = () =>
      reject(reader.error ?? new Error('Could not read the original uploaded image.'));
    reader.readAsDataURL(file);
  });

export function EditItemModal({ item: storedItem, onClose, onSave }: EditItemModalProps) {
  const item = normalizeJacketsItem(
    normalizeKnitwearItem(
      normalizeBagsItem(
        normalizeShoesItem(
          normalizeDressesItem(normalizeBottomsItem(normalizeTopsItem(storedItem))),
        ),
      ),
    ),
  );
  const [form, setForm] = useState({
    name: item.name,
    category: normalizeCategory(item.category),
    image_url: item.image_url || '',
    original_image_url: item.original_image_url || '',
    high_quality_cutout_url: item.high_quality_cutout_url || '',
    brand: item.brand || '',
    notes: item.notes || '',
    favorite: item.favorite,
    sub_category: item.sub_category || '',
    colors: item.colors && item.colors.length > 0 ? item.colors : item.color ? [item.color] : [],
    pattern: item.pattern || '',
    shoulder_neck_style: item.shoulder_neck_style || '',
    texture_material: item.texture_material || ([] as string[]),
    fit: normalizeFit(item.fit, normalizeCategory(item.category), item.sub_category),
    sleeve_length: item.sleeve_length === 'long' ? 'long sleeve' : item.sleeve_length || '',
    item_length: item.item_length || '',
    rise: item.rise || '',
    heel_height: normalizeHeelHeight(item.heel_height),
    boot_length: item.boot_length || '',
    bag_size: item.bag_size || '',
    style: Array.isArray(item.style) ? item.style : item.style ? [item.style] : ([] as Style[]),
    season: Array.isArray(item.season)
      ? item.season
      : item.season
        ? [item.season]
        : ([] as Season[]),
    background_removal_mode: (item.background_removal_mode ?? 'standard') as BackgroundRemovalMode,
  });

  const [replacementBackgroundRemovalMode, setReplacementBackgroundRemovalMode] =
    useState<BackgroundRemovalMode>(item.background_removal_mode ?? 'standard');

  const [saving, setSaving] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorPredictionIdRef = useRef(0);
  const colorSelectionRevisionRef = useRef(0);
  const [suggestedColorLabels, setSuggestedColorLabels] = useState<string[]>([]);
  const [predictingColors, setPredictingColors] = useState(false);
  const patternOptions = getPatternOptions(form.category, form.sub_category);
  const patternValue = getValidPattern(form.category, form.sub_category, form.pattern);
  const itemLengthOptions = getItemLengthOptions(form.category, form.sub_category);
  const itemLengthValue = getValidItemLength(form.category, form.sub_category, form.item_length);
  const hasSleeveLength = itemTypeHasSleeveLength(form.category, form.sub_category);
  const fitOptions = getFitOptions(form.category, form.sub_category);
  const fitValue = ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(
    form.category,
  )
    ? getValidFit(form.category, form.sub_category, form.fit || '')
    : form.fit;
  const riseValue = getValidRise(form.category, form.sub_category, form.rise);
  const heelHeightValue = getValidHeelHeight(form.category, form.sub_category, form.heel_height);
  const shoulderNeckValue = getValidShoulderNeckStyle(
    form.category,
    form.sub_category,
    form.shoulder_neck_style,
  );
  const sleeveOptions = getSleeveOptions(form.category, form.sub_category);
  const sleeveValue = hasSleeveLength
    ? getValidSleeveLength(form.category, form.sleeve_length, form.sub_category)
    : '';
  const resolvedImageUrl = useResolvedImageUrl(form.image_url);

  const handleColorToggle = (color: string) => {
    colorSelectionRevisionRef.current += 1;
    setForm((f) => {
      const newColors = f.colors.includes(color)
        ? f.colors.filter((c) => c !== color)
        : [...f.colors, color];
      return { ...f, colors: newColors };
    });
  };

  const applyReplacementColorPrediction = async (imageUrl: string) => {
    const predictionId = colorPredictionIdRef.current + 1;
    colorPredictionIdRef.current = predictionId;
    const selectionRevision = colorSelectionRevisionRef.current;
    setPredictingColors(true);
    if (import.meta.env.DEV) console.debug('[Edit Item AI] color request started');

    try {
      const prediction = await predictColors(imageUrl);
      if (predictionId !== colorPredictionIdRef.current) return;
      if (import.meta.env.DEV)
        console.debug('[Edit Item AI] color response received', prediction.labels);
      setSuggestedColorLabels(prediction.labels);
      if (selectionRevision !== colorSelectionRevisionRef.current) return;
      setForm((current) =>
        current.image_url === imageUrl
          ? {
              ...current,
              colors: prediction.colors,
            }
          : current,
      );
    } catch (predictionError) {
      console.warn(
        '[Edit Item AI] color error/fallback; manual colors were preserved.',
        predictionError,
      );
    } finally {
      if (predictionId === colorPredictionIdRef.current) {
        setPredictingColors(false);
        if (import.meta.env.DEV) console.debug('[Edit Item AI] color analysis finished');
      }
    }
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
        : season === 'all year'
          ? [season]
          : [...f.season.filter((s) => s !== 'all year'), season];
      return { ...f, season: newSeasons };
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessingImage(true);
    setError('');
    colorPredictionIdRef.current += 1;
    setPredictingColors(false);
    setSuggestedColorLabels([]);
    try {
      const originalImage = await readUploadedFile(file);
      let replacementImage = originalImage;
      try {
        const highQualitySource = await resizeImageToMaxDimension(originalImage);
        const { dataUrl: isolatedHighQualityImage } = await removeImageBackgroundByMode(
          highQualitySource,
          replacementBackgroundRemovalMode,
        );
        if (!isolatedHighQualityImage.startsWith('data:image/png')) {
          throw new Error('High-quality background removal returned an unusable image.');
        }
        replacementImage = isolatedHighQualityImage;
      } catch (sharedProcessingError) {
        console.warn(
          'High-quality cutout processing failed; trying the compressed fallback.',
          sharedProcessingError,
        );
        const compressedImage = await compressUploadedImage(file);
        replacementImage = compressedImage;
        try {
          const { dataUrl: isolatedImage } = await removeImageBackgroundByMode(
            compressedImage,
            replacementBackgroundRemovalMode,
          );
          if (!isolatedImage.startsWith('data:image/')) {
            throw new Error('Fallback background removal returned an unusable image.');
          }
          replacementImage = isolatedImage;
        } catch (fallbackError) {
          console.warn(
            'Automatic background removal fallback failed; using the compressed replacement image.',
            fallbackError,
          );
        }
      }
      setForm((current) => ({
        ...current,
        image_url: replacementImage,
        original_image_url: '',
        high_quality_cutout_url: '',
        background_removal_mode: replacementBackgroundRemovalMode,
      }));
      void applyReplacementColorPrediction(replacementImage);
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
    if (!getValidSubCategory(form.category, form.sub_category)) {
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
        original_image_url: form.original_image_url || undefined,
        high_quality_cutout_url: form.high_quality_cutout_url || undefined,
        background_removal_mode: form.background_removal_mode,
        brand: form.brand.trim(),
        notes: form.notes.trim(),
        favorite: form.favorite,
        sub_category: form.sub_category.trim() || undefined,
        colors: form.colors,
        pattern: patternValue || undefined,
        fit: categoryHasFit(form.category) ? fitValue || undefined : undefined,
        shoulder_neck_style: storedItem.shoulder_neck_style,
        texture_material: storedItem.texture_material,
        rise: riseValue || undefined,
        sleeve_length: hasSleeveLength ? sleeveValue || undefined : undefined,
        item_length: itemLengthOptions.length > 0 ? itemLengthValue || undefined : undefined,
        shoe_type: undefined,
        heel_height: form.category === 'shoes' ? heelHeightValue || undefined : undefined,
        boot_length:
          getValidBootLength(form.category, form.sub_category, form.boot_length) || undefined,
        bag_size: getValidBagSize(form.category, form.sub_category, form.bag_size) || undefined,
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
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto bg-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white px-6 py-4">
          <div>
            <h2 className="text-[11px] font-light uppercase tracking-[0.18em] text-stone-600">
              Edit Item
            </h2>
            <p className="mt-0.5 text-[9px] text-stone-400">Update the details for this piece</p>
          </div>
          <button
            onClick={onClose}
            className="text-stone-400 transition-colors hover:text-stone-600"
          >
            <X className="h-5 w-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {/* Image */}
          <div>
            <div className="relative mx-auto mb-2 h-28 w-24 overflow-hidden border border-stone-100 bg-stone-50">
              {hasImage ? (
                <img
                  src={resolvedImageUrl}
                  alt={form.name}
                  className="h-full w-full object-contain object-center"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-stone-100">
                  <ImagePlus className="h-5 w-5 text-stone-300" strokeWidth={1.5} />
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!processingImage) fileInputRef.current?.click();
                }}
                disabled={processingImage}
                className="absolute inset-0 flex items-center justify-center bg-stone-900/50 opacity-0 transition-opacity hover:opacity-100"
              >
                {processingImage ? (
                  <Loader2 className="h-5 w-5 animate-spin text-white" strokeWidth={1.5} />
                ) : (
                  <Upload className="h-5 w-5 text-white" strokeWidth={1.5} />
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
            <p className="text-center text-[9px] text-stone-400">
              {processingImage ? 'Preparing transparent cutout…' : 'Click to change image'}
            </p>
          </div>

          <div className="mx-auto -mt-2 max-w-sm space-y-2">
            <p className="text-center text-[9px] uppercase tracking-[0.14em] text-stone-400">
              Replacement cutout processing
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={replacementBackgroundRemovalMode === 'standard'}
                disabled={processingImage}
                onClick={() => setReplacementBackgroundRemovalMode('standard')}
                className={`border px-3 py-2 text-left transition-colors disabled:cursor-wait disabled:opacity-50 ${
                  replacementBackgroundRemovalMode === 'standard'
                    ? 'border-stone-500 bg-stone-50 text-stone-700'
                    : 'border-stone-200 text-stone-500 hover:border-stone-300'
                }`}
              >
                <span className="block text-[10px] tracking-wide">Standard Cutout</span>
              </button>
              <button
                type="button"
                aria-pressed={replacementBackgroundRemovalMode === 'preserve_texture'}
                disabled={processingImage}
                onClick={() => setReplacementBackgroundRemovalMode('preserve_texture')}
                className={`border px-3 py-2 text-left transition-colors disabled:cursor-wait disabled:opacity-50 ${
                  replacementBackgroundRemovalMode === 'preserve_texture'
                    ? 'border-stone-500 bg-stone-50 text-stone-700'
                    : 'border-stone-200 text-stone-500 hover:border-stone-300'
                }`}
              >
                <span className="block text-[10px] tracking-wide">Preserve Fine Texture</span>
                <span className="mt-1 block text-[8px] leading-relaxed text-stone-400">
                  Best for stripes, ribbed fabrics, and fine textures on clean white backgrounds.
                </span>
              </button>
            </div>
          </div>

          {/* Name */}
          <div>
            <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              Name *
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g., White Linen Blouse"
              className="w-full border-0 border-b border-stone-100 bg-transparent py-1.5 text-[11px] text-stone-600 placeholder-stone-300 focus:border-stone-500 focus:outline-none"
              autoFocus
            />
          </div>

          {/* Category & Sub-category */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                Category *
              </label>
              <SelectDropdown
                value={form.category}
                onChange={(value) => {
                  const category = value as Category;
                  setForm((f) => ({
                    ...f,
                    category,
                    sub_category: getValidSubCategory(category, f.sub_category),
                    boot_length: getValidBootLength(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.boot_length,
                    ),
                    bag_size: getValidBagSize(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.bag_size,
                    ),
                    rise: getValidRise(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.rise,
                    ),
                    shoulder_neck_style: getValidShoulderNeckStyle(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.shoulder_neck_style,
                    ),
                    texture_material: getValidTextureMaterials(
                      category,
                      f.texture_material,
                      getValidSubCategory(category, f.sub_category),
                    ),
                    pattern: getValidPattern(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.pattern,
                    ),
                    fit: ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(
                      category,
                    )
                      ? getValidFit(
                          category,
                          getValidSubCategory(category, f.sub_category),
                          f.fit || '',
                        )
                      : categoryHasFit(category)
                        ? normalizeFit(f.fit)
                        : '',
                    sleeve_length: itemTypeHasSleeveLength(
                      category,
                      getValidSubCategory(category, f.sub_category),
                    )
                      ? getValidSleeveLength(
                          category,
                          f.sleeve_length,
                          getValidSubCategory(category, f.sub_category),
                        )
                      : '',
                    item_length: getValidItemLength(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.item_length,
                    ),
                    heel_height: getValidHeelHeight(
                      category,
                      getValidSubCategory(category, f.sub_category),
                      f.heel_height,
                    ),
                  }));
                }}
                options={CATEGORY_OPTIONS.map((category) => ({
                  value: category,
                  label: getCategoryLabel(category),
                }))}
                ariaLabel="Category"
                className="w-full text-[11px]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                Type *
              </label>
              <SelectDropdown
                value={form.sub_category}
                onChange={(subCategory) => {
                  setForm((f) => ({
                    ...f,
                    sub_category: subCategory,
                    boot_length: getValidBootLength(f.category, subCategory, f.boot_length),
                    bag_size: getValidBagSize(f.category, subCategory, f.bag_size),
                    heel_height:
                      f.category === 'shoes'
                        ? getValidHeelHeight(f.category, subCategory, f.heel_height)
                        : f.heel_height,
                    rise: getValidRise(f.category, subCategory, f.rise),
                    texture_material: ['bottoms', 'dresses'].includes(f.category)
                      ? getValidTextureMaterials(f.category, f.texture_material, subCategory)
                      : f.texture_material,
                    fit: ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(
                      f.category,
                    )
                      ? getValidFit(f.category, subCategory, f.fit || '')
                      : f.fit,
                    shoulder_neck_style: getValidShoulderNeckStyle(
                      f.category,
                      subCategory,
                      f.shoulder_neck_style,
                    ),
                    pattern: getValidPattern(f.category, subCategory, f.pattern),
                    sleeve_length: itemTypeHasSleeveLength(f.category, subCategory)
                      ? ['tops', 'dresses', 'knitwear', 'jackets-coats'].includes(f.category)
                        ? getValidSleeveLength(f.category, f.sleeve_length, subCategory)
                        : f.sleeve_length
                      : '',
                    item_length: getValidItemLength(f.category, subCategory, f.item_length),
                  }));
                }}
                options={[
                  { value: '', label: 'Select type' },
                  ...getTypeOptions(form.category).map((type) => ({ value: type, label: type })),
                ]}
                ariaLabel="Type"
                className="w-full text-[11px]"
              />
            </div>
          </div>

          {/* Brand */}
          <div>
            <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              Brand
            </label>
            <BrandAutocomplete
              value={form.brand}
              onChange={(brand) => setForm((f) => ({ ...f, brand }))}
              placeholder="Optional"
              className="w-full border-0 border-b border-stone-100 bg-transparent py-1.5 text-[11px] text-stone-600 placeholder-stone-300 focus:border-stone-500 focus:outline-none"
            />
          </div>

          {/* Colors */}
          <div>
            <label className="mb-2 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              Colors
            </label>
            {form.category !== 'tops' && predictingColors && (
              <p className="mb-2 text-[9px] text-stone-400">
                AI is checking the replacement image colors…
              </p>
            )}
            {form.category !== 'tops' && !predictingColors && suggestedColorLabels.length > 0 && (
              <p className="mb-2 text-[9px] text-stone-400">
                AI suggested:{' '}
                <span className="text-stone-600">{suggestedColorLabels.join(', ')}</span>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map(({ value: color, hex }) => {
                const isSelected = form.colors.includes(color);
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => handleColorToggle(color)}
                    className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[10px] uppercase tracking-wide transition-all ${
                      isSelected
                        ? 'border-stone-800 bg-stone-800 text-white'
                        : 'border-stone-200 text-stone-500 hover:border-stone-400'
                    } capitalize`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full border border-stone-300"
                      style={{ backgroundColor: hex }}
                    />
                    {color}
                  </button>
                );
              })}
            </div>
          </div>

          {form.category === 'tops' ? (
            <TopAttributeFields
              category={form.category}
              subCategory={form.sub_category}
              fit={fitValue}
              itemLength={itemLengthValue}
              sleeveLength={sleeveValue}
              pattern={patternValue}
              onFitChange={(fit) => setForm((f) => ({ ...f, fit }))}
              onLengthChange={(item_length) => setForm((f) => ({ ...f, item_length }))}
              onSleeveChange={(sleeve_length) => setForm((f) => ({ ...f, sleeve_length }))}
              onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
              shoulderNeckStyle={shoulderNeckValue}
              textureMaterial={form.texture_material}
              onShoulderChange={(shoulder_neck_style) =>
                setForm((f) => ({ ...f, shoulder_neck_style }))
              }
              onTextureChange={(texture_material) => setForm((f) => ({ ...f, texture_material }))}
            />
          ) : form.category === 'bottoms' ? (
            <BottomAttributeFields
              category={form.category}
              subCategory={form.sub_category}
              fit={fitValue}
              itemLength={itemLengthValue}
              rise={riseValue}
              pattern={patternValue}
              textureMaterial={form.texture_material}
              onFitChange={(fit) => setForm((f) => ({ ...f, fit }))}
              onLengthChange={(item_length) => setForm((f) => ({ ...f, item_length }))}
              onRiseChange={(rise) => setForm((f) => ({ ...f, rise }))}
              onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
              onTextureChange={(texture_material) => setForm((f) => ({ ...f, texture_material }))}
            />
          ) : form.category === 'dresses' ? (
            <DressAttributeFields
              category={form.category}
              subCategory={form.sub_category}
              fit={fitValue}
              itemLength={itemLengthValue}
              sleeveLength={sleeveValue}
              pattern={patternValue}
              onFitChange={(fit) => setForm((f) => ({ ...f, fit }))}
              onLengthChange={(item_length) => setForm((f) => ({ ...f, item_length }))}
              onSleeveChange={(sleeve_length) => setForm((f) => ({ ...f, sleeve_length }))}
              onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
              shoulderNeckStyle={shoulderNeckValue}
              textureMaterial={form.texture_material}
              onShoulderChange={(shoulder_neck_style) =>
                setForm((f) => ({ ...f, shoulder_neck_style }))
              }
              onTextureChange={(texture_material) => setForm((f) => ({ ...f, texture_material }))}
            />
          ) : form.category === 'shoes' ? (
            <ShoeAttributeFields
              category={form.category}
              subCategory={form.sub_category}
              heelHeight={heelHeightValue}
              bootLength={form.boot_length}
              pattern={patternValue}
              onHeelChange={(heel_height) => setForm((f) => ({ ...f, heel_height }))}
              onBootLengthChange={(boot_length) => setForm((f) => ({ ...f, boot_length }))}
              onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
            />
          ) : form.category === 'knitwear' ? (
            <KnitwearAttributeFields
              category={form.category}
              subCategory={form.sub_category}
              fit={fitValue}
              itemLength={itemLengthValue}
              sleeveLength={sleeveValue}
              pattern={patternValue}
              onFitChange={(fit) => setForm((f) => ({ ...f, fit }))}
              onLengthChange={(item_length) => setForm((f) => ({ ...f, item_length }))}
              onSleeveChange={(sleeve_length) => setForm((f) => ({ ...f, sleeve_length }))}
              onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
            />
          ) : form.category === 'jackets-coats' ? (
            <JacketsAttributeFields
              category={form.category}
              subCategory={form.sub_category}
              fit={fitValue}
              itemLength={itemLengthValue}
              sleeveLength={sleeveValue}
              pattern={patternValue}
              onFitChange={(fit) => setForm((f) => ({ ...f, fit }))}
              onLengthChange={(item_length) => setForm((f) => ({ ...f, item_length }))}
              onSleeveChange={(sleeve_length) => setForm((f) => ({ ...f, sleeve_length }))}
              onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
            />
          ) : (
            <>
              {/* Pattern & Fit */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                    Pattern
                  </label>
                  <SelectDropdown
                    value={patternValue}
                    onChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
                    options={[
                      { value: '', label: 'Select pattern' },
                      ...patternOptions.map((pattern) => ({ value: pattern, label: pattern })),
                    ]}
                    ariaLabel="Pattern"
                    capitalizeOptions
                    className="w-full text-[11px]"
                  />
                </div>
                {getBagSizeOptions(form.category, form.sub_category).length > 0 && (
                  <div className="min-w-0">
                    <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                      Size
                    </label>
                    <SelectDropdown
                      value={form.bag_size}
                      onChange={(bag_size) => setForm((f) => ({ ...f, bag_size }))}
                      options={[
                        { value: '', label: 'Select size' },
                        ...getBagSizeOptions(form.category, form.sub_category).map((value) => ({
                          value,
                          label: value,
                        })),
                      ]}
                      ariaLabel="Bag size"
                      capitalizeOptions
                      className="w-full text-[11px]"
                    />
                  </div>
                )}
                {categoryHasFit(form.category) && (
                  <div>
                    <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                      Fit
                    </label>
                    <SelectDropdown
                      value={fitValue}
                      onChange={(fit) => setForm((f) => ({ ...f, fit }))}
                      options={[
                        { value: '', label: 'Select fit' },
                        ...fitOptions.map((fit) => ({ value: fit, label: fit })),
                      ]}
                      ariaLabel="Fit"
                      capitalizeOptions
                      className="w-full text-[11px]"
                    />
                  </div>
                )}
              </div>

              {/* Sleeve Length & Item Length - Conditional */}
              <div className="grid grid-cols-2 gap-4">
                {hasSleeveLength && (
                  <div>
                    <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                      Sleeve Length
                    </label>
                    <SelectDropdown
                      value={sleeveValue}
                      onChange={(sleeveLength) =>
                        setForm((f) => ({ ...f, sleeve_length: sleeveLength }))
                      }
                      options={[
                        { value: '', label: 'Select sleeve length' },
                        ...sleeveOptions.map((sleeve) => ({ value: sleeve, label: sleeve })),
                      ]}
                      ariaLabel="Sleeve length"
                      capitalizeOptions
                      className="w-full text-[11px]"
                    />
                  </div>
                )}
                {itemLengthOptions.length > 0 && (
                  <div>
                    <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                      Length
                    </label>
                    <SelectDropdown
                      value={itemLengthValue}
                      onChange={(itemLength) => setForm((f) => ({ ...f, item_length: itemLength }))}
                      options={[
                        { value: '', label: 'Select length' },
                        ...itemLengthOptions.map((length) => ({ value: length, label: length })),
                      ]}
                      ariaLabel="Item length"
                      capitalizeOptions
                      className="w-full text-[11px]"
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {/* Style */}
          <div>
            <label className="mb-2 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              Style
            </label>
            <div className="max-h-32 space-y-1.5 overflow-y-auto">
              {STYLE_OPTIONS.map((s) => (
                <label key={s} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.style.includes(s)}
                    onChange={() => handleStyleToggle(s)}
                    className="h-3 w-3 cursor-pointer border border-stone-200 bg-transparent"
                  />
                  <span className="text-[11px] capitalize text-stone-600">{s}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Season */}
          <div>
            <label className="mb-2 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              Season
            </label>
            <div className="space-y-1.5">
              {SEASON_OPTIONS.map((s) => (
                <label key={s} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.season.includes(s)}
                    onChange={() => handleSeasonToggle(s)}
                    className="h-3 w-3 cursor-pointer border border-stone-200 bg-transparent"
                  />
                  <span className="text-[11px] capitalize text-stone-600">{s}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
              Notes
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="How does it fit? When do you wear it?"
              rows={2}
              className="w-full resize-none border border-stone-100 bg-transparent px-3 py-2 text-[11px] text-stone-600 placeholder-stone-300 focus:border-stone-300 focus:outline-none"
            />
          </div>

          {error && <p className="text-[11px] tracking-wide text-rose-500">{error}</p>}

          {/* Actions */}
          <div className="flex justify-between border-t border-stone-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || processingImage}
              className="flex items-center gap-1.5 bg-stone-800 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
              ) : (
                <Check className="h-3 w-3" strokeWidth={2.5} />
              )}
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
