import { useState, useRef } from 'react';
import { X, ImagePlus, Loader2, Check, Sparkles, Wand2 } from 'lucide-react';
import { Category, Style, Season, ClothingItem, AITags, getCategoryLabel, getTypeOptions, getValidSubCategory, normalizeFit, normalizeAITags, CATEGORY_OPTIONS, STYLE_OPTIONS, SEASON_OPTIONS, FIT_OPTIONS, HEEL_HEIGHT_OPTIONS, COLOR_VALUES, getPatternOptions, getValidPattern, getItemLengthOptions, getValidItemLength, categoryHasFit, categoryHasSleeves, getSleeveOptions, getValidSleeveLength } from '../lib/supabase';
import { BrandAutocomplete } from './BrandAutocomplete';
import { ImageEditor } from './ImageEditor';
import { analyzeClothingImage } from '../lib/imageClassifier';
import { compressUploadedImage, processToCatalogImage, resizeImageToMaxDimension } from '../lib/imageProcessing';
import { BackgroundRemovalMode, removeImageBackgroundByMode } from '../lib/whiteBackgroundRemoval';
import { predictCategory } from '../lib/categoryPrediction';
import { SelectDropdown } from './SelectDropdown';

interface UploadModalProps {
  onClose: () => void;
  onSave: (item: Omit<ClothingItem, 'id' | 'created_at'>) => Promise<void>;
}

declare global {
  interface Window {
    __DIGITAL_CLOSET_BYPASS_UPLOAD_COMPRESSION__?: boolean;
    __DIGITAL_CLOSET_BYPASS_BACKGROUND_REMOVAL__?: boolean;
    __DIGITAL_CLOSET_BYPASS_CATALOG_PROCESSING__?: boolean;
  }
}

const readUploadedFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === 'string'
    ? resolve(reader.result)
    : reject(new Error('Could not read the original uploaded image.'));
  reader.onerror = () => reject(reader.error ?? new Error('Could not read the original uploaded image.'));
  reader.readAsDataURL(file);
});


type Step = 'source' | 'choice' | 'edit' | 'tagging' | 'tagging-choice' | 'review';

const EMPTY_AI_TAGS: AITags = {
  category: '',
  subCategory: '',
  colors: [],
  pattern: '',
  fit: '',
  sleeveLength: '',
  itemLength: '',
  style: '',
  season: '',
};

export function UploadModal({ onClose, onSave }: UploadModalProps) {
  const [step, setStep] = useState<Step>('source');
  const [originalImageUrl, setOriginalImageUrl] = useState<string>('');
  const [originalUploadedImageUrl, setOriginalUploadedImageUrl] = useState<string>('');
  const [highQualityCutoutUrl, setHighQualityCutoutUrl] = useState<string>('');
  const [editorCutoutUrl, setEditorCutoutUrl] = useState<string>('');
  const [form, setForm] = useState({
    name: '',
    category: '' as Category | '',
    color: '',
    style: [] as Style[],
    season: [] as Season[],
    image_url: '',
    brand: '',
    notes: '',
    favorite: false,
    user_id: null as string | null,
    sub_category: '',
    colors: [] as string[],
    pattern: '',
    fit: '',
    sleeve_length: '',
    item_length: '',
    heel_height: '',
    has_image: false,
    background_removal_mode: 'standard' as BackgroundRemovalMode,
  });
  const [preview, setPreview] = useState<string>('');
  const [workingImageUrl, setWorkingImageUrl] = useState<string>('');
  const [processingUpload, setProcessingUpload] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorAnalysisIdRef = useRef(0);
  const colorAnalysisCacheRef = useRef<{ imageUrl: string; result: Promise<AITags> } | null>(null);

  // AI tagging state
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [aiTags, setAiTags] = useState<AITags | null>(null);
  const [tagMode, setTagMode] = useState<'use' | 'fix' | null>(null);

  const hasImage = !!workingImageUrl;
  const typeOptions = getTypeOptions(form.category);
  const patternOptions = getPatternOptions(form.category, form.sub_category);
  const patternValue = getValidPattern(form.category, form.sub_category, form.pattern);
  const itemLengthOptions = getItemLengthOptions(form.category, form.sub_category);
  const itemLengthValue = getValidItemLength(form.category, form.sub_category, form.item_length);
  const sleeveOptions = getSleeveOptions(form.category);
  const sleeveValue = getValidSleeveLength(form.category, form.sleeve_length);

  const getColorAnalysis = (imageUrl: string): Promise<AITags> => {
    const cached = colorAnalysisCacheRef.current;
    if (cached?.imageUrl === imageUrl) return cached.result;

    const result = analyzeClothingImage(imageUrl);
    colorAnalysisCacheRef.current = { imageUrl, result };
    result.catch(() => {
      if (colorAnalysisCacheRef.current?.result === result) {
        colorAnalysisCacheRef.current = null;
      }
    });
    return result;
  };

  const applyDetectedColors = async (imageUrl: string) => {
    const analysisId = colorAnalysisIdRef.current + 1;
    colorAnalysisIdRef.current = analysisId;

    try {
      const tags = await getColorAnalysis(imageUrl);
      if (analysisId !== colorAnalysisIdRef.current) return;

      const suggestedColors = tags.colors.filter((color) => COLOR_VALUES.includes(color));
      if (suggestedColors.length === 0) return;

      setForm((f) => ({
        ...f,
        colors: f.image_url === imageUrl ? suggestedColors : f.colors,
        color: f.image_url === imageUrl ? suggestedColors[0] : f.color,
      }));
    } catch (err) {
      console.warn('Local color detection failed:', err);
    }
  };

  const handleImageFile = async (file: File) => {
    if (processingUpload) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file.');
      return;
    }

    setProcessingUpload(true);
    setError('');
    const backgroundRemovalMode = form.background_removal_mode;
    try {
      const originalUpload = await readUploadedFile(file);
      setOriginalUploadedImageUrl(originalUpload);
      setOriginalImageUrl(originalUpload);
      setPreview(originalUpload);

      let routingColors = form.colors;
      try {
        const tags = await getColorAnalysis(originalUpload);
        const suggestedColors = tags.colors.filter((color) => COLOR_VALUES.includes(color));
        if (suggestedColors.length > 0) routingColors = suggestedColors;
      } catch (analysisError) {
        console.warn('Local color detection failed before background removal.', analysisError);
      }

      const bypassBackgroundRemoval = import.meta.env.DEV
        && window.__DIGITAL_CLOSET_BYPASS_BACKGROUND_REMOVAL__ === true;
      const bypassCatalogProcessing = import.meta.env.DEV
        && window.__DIGITAL_CLOSET_BYPASS_CATALOG_PROCESSING__ === true;
      let finalImageUrl = originalUpload;
      let nextHighQualityCutoutUrl = '';
      let nextEditorCutoutUrl = '';

      try {
        const highQualitySource = await resizeImageToMaxDimension(originalUpload);
        setOriginalImageUrl(highQualitySource);
        const removalResult = bypassBackgroundRemoval
          ? { dataUrl: highQualitySource, method: 'debug-bypass' }
          : await removeImageBackgroundByMode(highQualitySource, backgroundRemovalMode);
        const isolatedImageUrl = removalResult.dataUrl;
        if (!isolatedImageUrl.startsWith('data:image/')) {
          throw new Error('Background removal returned an unusable image.');
        }
        if (!bypassBackgroundRemoval && !isolatedImageUrl.startsWith('data:image/png')) {
          throw new Error('High-quality background removal returned an unusable image.');
        }
        nextHighQualityCutoutUrl = isolatedImageUrl;
        nextEditorCutoutUrl = isolatedImageUrl;
        const catalogImageUrl = bypassCatalogProcessing
          ? isolatedImageUrl
          : (await processToCatalogImage(isolatedImageUrl)).dataUrl;
        if (!bypassCatalogProcessing && !catalogImageUrl.startsWith('data:image/png')) {
          throw new Error('Transparent image processing returned an unusable image.');
        }
        finalImageUrl = catalogImageUrl;
      } catch (sharedProcessingError) {
        console.warn('Shared high-quality image processing failed; trying the catalog fallback.', sharedProcessingError);

        const bypassUploadCompression = import.meta.env.DEV
          && window.__DIGITAL_CLOSET_BYPASS_UPLOAD_COMPRESSION__ === true;
        const fallbackSource = bypassUploadCompression
          ? originalUpload
          : await compressUploadedImage(file);
        finalImageUrl = fallbackSource;

        try {
          const fallbackRemovalResult = bypassBackgroundRemoval
            ? { dataUrl: fallbackSource, method: 'debug-bypass' }
            : await removeImageBackgroundByMode(fallbackSource, backgroundRemovalMode);
          const fallbackCutoutUrl = fallbackRemovalResult.dataUrl;
          if (!fallbackCutoutUrl.startsWith('data:image/')) {
            throw new Error('Fallback background removal returned an unusable image.');
          }
          if (!nextEditorCutoutUrl) nextEditorCutoutUrl = fallbackCutoutUrl;
          const fallbackCatalogImageUrl = bypassCatalogProcessing
            ? fallbackCutoutUrl
            : (await processToCatalogImage(fallbackCutoutUrl)).dataUrl;
          if (!bypassCatalogProcessing && !fallbackCatalogImageUrl.startsWith('data:image/png')) {
            throw new Error('Fallback catalog processing returned an unusable image.');
          }
          finalImageUrl = fallbackCatalogImageUrl;
        } catch (fallbackError) {
          console.warn('Automatic background removal fallback failed; using the compressed image.', fallbackError);
        }
      }

      setPreview(finalImageUrl);
      setWorkingImageUrl(finalImageUrl);
      setHighQualityCutoutUrl(nextHighQualityCutoutUrl);
      setEditorCutoutUrl(nextEditorCutoutUrl);
      setForm((f) => ({
        ...f,
        image_url: finalImageUrl,
        has_image: true,
        colors: routingColors.length > 0 ? routingColors : f.colors,
        color: routingColors[0] || f.color,
      }));
      applyDetectedColors(finalImageUrl);
    } catch (error) {
      console.error('Error compressing uploaded image:', error);
      setError('Could not process this image. Please try another file.');
    } finally {
      setProcessingUpload(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleImageFile(file);
  };

  const handleAnalyzeImage = async () => {
    if (!form.image_url) return;
    setAnalyzing(true);
    setAnalyzeError('');
    try {
      const [colorResult, categoryResult] = await Promise.allSettled([
        getColorAnalysis(form.image_url),
        predictCategory(form.image_url),
      ]);

      if (colorResult.status === 'rejected') {
        console.warn('Local color detection failed:', colorResult.reason);
      }

      const categoryPrediction = categoryResult.status === 'fulfilled' ? categoryResult.value : null;
      if (colorResult.status === 'rejected' && !categoryPrediction) {
        setAnalyzeError('Could not analyze image. You can still add tags manually.');
        return;
      }

      const tags = colorResult.status === 'fulfilled' ? colorResult.value : EMPTY_AI_TAGS;
      const category = categoryPrediction?.category || tags.category;
      setAiTags(normalizeAITags({ ...tags, category }));
    } finally {
      setAnalyzing(false);
    }
  };

  const applyAiTags = () => {
    if (!aiTags) return;
    const validatedTags = normalizeAITags(aiTags);
    setForm((f) => ({
      ...f,
      category: validatedTags.category as Category | '',
      sub_category: validatedTags.subCategory,
      colors: validatedTags.colors,
      color: validatedTags.colors[0] || '',
      pattern: validatedTags.pattern,
      fit: validatedTags.fit,
      sleeve_length: validatedTags.sleeveLength,
      item_length: validatedTags.itemLength,
      style: validatedTags.style ? [validatedTags.style as Style] : [],
      season: validatedTags.season ? [validatedTags.season as Season] : [],
    }));
  };

  const goToChoice = () => {
    if (!form.image_url) {
      setError('Add a photo of the piece.');
      return;
    }
    setError('');
    setStep('choice');
  };

  const goToEdit = () => {
    setError('');
    setStep('edit');
  };

  const goToTaggingSkipEdit = () => {
    setError('');
    setForm((current) => ({ ...current, image_url: workingImageUrl, has_image: true }));
    goToTagging();
  };

  const goToTagging = () => {
    if (!hasImage) {
      setError('Add a photo of the piece.');
      return;
    }
    setError('');
    setStep('tagging-choice');
  };

  const startAiAnalysis = () => {
    setTagMode('use');
    setStep('tagging');
    handleAnalyzeImage();
  };

  const startManualTag = () => {
    // Clear AI tags and go to review with empty form
    setTagMode(null);
    setAiTags(null);
    setAnalyzeError('');
    setStep('review');
  };

  const goToReview = () => {
    setStep('review');
  };

  // Handle processed image from editor
  const handleProcessedImage = (processedImageUrl: string) => {
    setWorkingImageUrl(processedImageUrl);
    setForm((f) => ({ ...f, image_url: processedImageUrl, has_image: true }));
    setPreview(processedImageUrl);
    applyDetectedColors(processedImageUrl);
    goToTagging();
  };

  // Skip image editing
  const handleSkipEdit = () => {
    goToTagging();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasImage) {
      setError('Add a photo of the piece.');
      return;
    }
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
      // Map all form fields to the item
      const itemToSave = {
        name: form.name.trim(),
        category: form.category as Category,
        color: form.colors[0] || '',
        style: form.style,
        season: form.season,
        image_url: workingImageUrl || form.image_url || '',
        original_image_url: originalUploadedImageUrl || undefined,
        high_quality_cutout_url: highQualityCutoutUrl || undefined,
        background_removal_mode: form.background_removal_mode,
        brand: form.brand.trim(),
        notes: form.notes.trim(),
        favorite: form.favorite,
        user_id: form.user_id,
        sub_category: form.sub_category.trim() || undefined,
        colors: form.colors,
        pattern: patternValue || undefined,
        fit: categoryHasFit(form.category) ? form.fit || undefined : undefined,
        sleeve_length: categoryHasSleeves(form.category) ? sleeveValue || undefined : undefined,
        item_length: itemLengthOptions.length > 0 ? itemLengthValue || undefined : undefined,
        shoe_type: undefined,
        heel_height: form.category === 'shoes' ? form.heel_height || undefined : undefined,
        has_image: hasImage,
      };

      await onSave(itemToSave);
      onClose();
    } catch (err) {
      console.error('Error saving item:', err);
      const errorMessage = err instanceof Error ? err.message : 'Failed to save item';
      setError(`Could not save: ${errorMessage}. Please try again.`);
      setSaving(false);
    }
  };

  const toggleColor = (color: string) => {
    setForm((f) => ({
      ...f,
      colors: f.colors.includes(color)
        ? f.colors.filter((c) => c !== color)
        : [...f.colors, color],
    }));
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-white w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-stone-100 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-[13px] font-light tracking-[0.22em] uppercase text-stone-700">Add a Piece</h2>
            <p className="text-[10px] text-stone-400 mt-0.5 tracking-wide">
              {step === 'source'
                ? 'Upload your piece'
                : step === 'choice'
                ? 'Choose next step'
                : step === 'edit'
                ? 'Style the photo'
                : step === 'tagging-choice'
                ? 'Choose tagging method'
                : step === 'tagging'
                ? 'AI is analyzing'
                : 'Review & save'}
            </p>
          </div>
          <button onClick={onClose} className="text-stone-300 hover:text-stone-600 transition-colors">
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Step 1: Source */}
        {step === 'source' && (
          <div className="px-7 py-6 space-y-5">
            {/* Image upload area */}
            <div className="space-y-4">
              <div
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                onClick={() => {
                  if (!processingUpload) fileInputRef.current?.click();
                }}
                className={`relative mx-auto flex aspect-[3/4] w-full max-w-[300px] items-center justify-center overflow-hidden rounded-[4px] border border-dashed bg-stone-50/40 transition-colors duration-200 ${
                  processingUpload
                    ? 'cursor-wait border-stone-300'
                    : 'cursor-pointer border-stone-200 hover:border-stone-400 hover:bg-stone-50/70'
                }`}
              >
                {preview ? (
                  <img src={preview} alt="Preview" className="w-full h-full object-contain object-center" />
                ) : (
                  <div className="px-8 text-center">
                    <ImagePlus className="mx-auto mb-4 h-9 w-9 text-stone-300" strokeWidth={1} />
                    <p className="text-[11px] uppercase tracking-[0.14em] text-stone-600">Upload a photo</p>
                    <p className="mt-2 text-[10px] tracking-wide text-stone-400">Click to browse or drag and drop</p>
                    <p className="mt-1 text-[9px] text-stone-300">One image is required</p>
                  </div>
                )}
                {processingUpload && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-[1px]">
                    <Loader2 className="mb-2 h-5 w-5 animate-spin text-stone-500" strokeWidth={1.5} />
                    <p className="text-[9px] uppercase tracking-[0.12em] text-stone-500">Preparing cutout</p>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  disabled={processingUpload}
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>

              <div className="mx-auto max-w-md space-y-2">
                <p className="text-center text-[8px] tracking-[0.14em] uppercase text-stone-400">Cutout processing</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={form.background_removal_mode === 'standard'}
                    disabled={processingUpload}
                    onClick={() => setForm((current) => ({ ...current, background_removal_mode: 'standard' }))}
                    className={`border px-3 py-2 text-left transition-colors disabled:cursor-wait disabled:opacity-50 ${
                      form.background_removal_mode === 'standard'
                        ? 'border-stone-300 bg-stone-50 text-stone-700'
                        : 'border-stone-100 text-stone-400 hover:border-stone-300'
                    }`}
                  >
                    <span className="block text-[9px] tracking-wide">Standard Cutout</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={form.background_removal_mode === 'preserve_texture'}
                    disabled={processingUpload}
                    onClick={() => setForm((current) => ({ ...current, background_removal_mode: 'preserve_texture' }))}
                    className={`border px-3 py-2 text-left transition-colors disabled:cursor-wait disabled:opacity-50 ${
                      form.background_removal_mode === 'preserve_texture'
                        ? 'border-stone-300 bg-stone-50 text-stone-700'
                        : 'border-stone-100 text-stone-400 hover:border-stone-300'
                    }`}
                  >
                    <span className="block text-[9px] tracking-wide">Preserve Fine Texture</span>
                    <span className="mt-1 block text-[8px] leading-relaxed text-stone-400">
                      Best for stripes, ribbed fabrics, and fine textures on clean white backgrounds.
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <p className="text-[11px] text-rose-500 tracking-wide">{error}</p>
            )}

            {/* Continue */}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={goToChoice}
                disabled={processingUpload || !hasImage}
                className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2.5 hover:bg-stone-700 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Wand2 className="w-3 h-3" strokeWidth={1.5} />
                Next
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Choice Screen */}
        {step === 'choice' && (
          <div className="px-7 py-6 space-y-6">
            <div className="flex justify-center">
              <div className="w-32 h-40 bg-stone-50/50 border border-stone-100 overflow-hidden">
                <img src={preview} alt="Preview" className="w-full h-full object-contain object-center" />
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-[11px] text-stone-600 text-center">What would you like to do?</p>

              <button
                type="button"
                onClick={goToEdit}
                className="w-full flex items-center justify-center gap-2 text-[11px] tracking-[0.14em] uppercase bg-stone-100 text-stone-700 px-4 py-3 hover:bg-stone-200 transition-colors border border-stone-200"
              >
                <Wand2 className="w-4 h-4" strokeWidth={1.5} />
                Style Photo
              </button>

              <button
                type="button"
                onClick={goToTaggingSkipEdit}
                className="w-full flex items-center justify-center gap-2 text-[11px] tracking-[0.14em] uppercase bg-stone-800 text-white px-4 py-3 hover:bg-stone-700 transition-colors"
              >
                <Sparkles className="w-4 h-4" strokeWidth={1.5} />
                Continue to Tags
              </button>
            </div>

            <div className="text-[9px] text-stone-400 text-center leading-relaxed">
              Style Photo: Clean up and adjust the image<br />
              Continue to Tags: Skip styling and add item details
            </div>
          </div>
        )}

        {/* Step 3: Image Editor */}
        {step === 'edit' && (
          <div className="px-7 py-6">
            <ImageEditor
              imageSource={originalImageUrl}
              processedCutoutSource={editorCutoutUrl || undefined}
              backgroundRemovalMode={form.background_removal_mode}
              onSave={handleProcessedImage}
              onSkip={handleSkipEdit}
            />
          </div>
        )}

        {/* Step 3.5: Tagging Choice */}
        {step === 'tagging-choice' && (
          <div className="px-7 py-6 space-y-6">
            <div className="flex justify-center">
              <div className="w-32 h-40 bg-stone-50/50 border border-stone-100 overflow-hidden">
                <img src={preview} alt="Preview" className="w-full h-full object-contain object-center" />
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-[11px] text-stone-600 text-center">How would you like to tag this item?</p>

              <button
                type="button"
                onClick={startAiAnalysis}
                className="w-full flex items-center justify-start gap-3 text-[11px] tracking-[0.14em] uppercase bg-gradient-to-r from-blue-50 to-blue-50/50 text-stone-700 px-4 py-3 hover:from-blue-100 hover:to-blue-50 transition-colors border border-blue-200 text-left"
              >
                <Sparkles className="w-5 h-5 text-blue-600 flex-shrink-0" strokeWidth={1.5} />
                <div>
                  <div className="font-medium">Use AI Suggestions</div>
                  <div className="text-[9px] text-stone-500 font-normal tracking-normal">Review AI tags before saving</div>
                </div>
              </button>

              <button
                type="button"
                onClick={startManualTag}
                className="w-full flex items-center justify-start gap-3 text-[11px] tracking-[0.14em] uppercase bg-stone-100 text-stone-700 px-4 py-3 hover:bg-stone-200 transition-colors border border-stone-200 text-left"
              >
                <ImagePlus className="w-5 h-5 text-stone-600 flex-shrink-0" strokeWidth={1.5} />
                <div>
                  <div className="font-medium">Manual Tag</div>
                  <div className="text-[9px] text-stone-500 font-normal tracking-normal">Fill in all details yourself</div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Step 4: AI Tagging */}
        {step === 'tagging' && (
          <div className="px-7 py-6 space-y-6">
            {/* Image preview */}
            <div className="flex justify-center">
              <div className="w-32 h-40 bg-stone-50/50 border border-stone-100 overflow-hidden">
                <img src={preview} alt="Preview" className="w-full h-full object-contain object-center" />
              </div>
            </div>

            {analyzing && (
              <div className="text-center space-y-3">
                <div className="flex justify-center">
                  <Loader2 className="w-8 h-8 text-stone-400 animate-spin" strokeWidth={1.5} />
                </div>
                <p className="text-[11px] text-stone-500 tracking-wide">Analyzing your clothing item...</p>
                <p className="text-[9px] text-stone-300">Identifying category, style, colors, and more</p>
              </div>
            )}

            {analyzeError && !aiTags && (
              <div className="text-center space-y-4">
                <p className="text-[11px] text-stone-500">{analyzeError}</p>
                <p className="text-[10px] text-stone-400">You can add tags manually in the next step.</p>
                <div className="flex gap-3 justify-center">
                  <button
                    type="button"
                    onClick={() => { setTagMode(null); setStep('tagging-choice'); }}
                    className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-5 py-2.5 hover:text-stone-700 transition-colors border border-stone-200"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={startManualTag}
                    className="text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2.5 hover:bg-stone-700 transition-colors"
                  >
                    Continue Manually
                  </button>
                </div>
              </div>
            )}

            {!analyzing && aiTags && (
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-2 text-stone-500">
                  <Sparkles className="w-4 h-4" strokeWidth={1.5} />
                  <span className="text-[10px] tracking-[0.16em] uppercase">AI Suggestions</span>
                </div>

                {/* AI Tags preview */}
                <div className="bg-stone-50/50 border border-stone-100 p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[10px]">
                    <div><span className="text-stone-400">Category:</span> <span className="text-stone-700 capitalize">{getCategoryLabel(aiTags.category)}</span></div>
                    {aiTags.subCategory && <div><span className="text-stone-400">Type:</span> <span className="text-stone-700 capitalize">{aiTags.subCategory}</span></div>}
                    <div><span className="text-stone-400">Colors:</span> <span className="text-stone-700 capitalize">{aiTags.colors.join(', ')}</span></div>
                    <div><span className="text-stone-400">Pattern:</span> <span className="text-stone-700 capitalize">{aiTags.pattern}</span></div>
                    <div><span className="text-stone-400">Fit:</span> <span className="text-stone-700 capitalize">{aiTags.fit}</span></div>
                    <div><span className="text-stone-400">Sleeve:</span> <span className="text-stone-700 capitalize">{aiTags.sleeveLength}</span></div>
                    {aiTags.itemLength && <div><span className="text-stone-400">Length:</span> <span className="text-stone-700 capitalize">{aiTags.itemLength}</span></div>}
                    <div><span className="text-stone-400">Style:</span> <span className="text-stone-700 capitalize">{aiTags.style}</span></div>
                    <div><span className="text-stone-400">Season:</span> <span className="text-stone-700 capitalize">{aiTags.season}</span></div>
                  </div>
                </div>

                <div className="flex gap-3 justify-center pt-2">
                  {tagMode === 'use' && (
                    <>
                      <button
                        type="button"
                        onClick={() => { setAiTags(null); setAnalyzeError(''); setTagMode(null); setStep('tagging-choice'); }}
                        className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-4 py-2 hover:text-stone-700 transition-colors"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => { applyAiTags(); goToReview(); }}
                        className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2.5 hover:bg-stone-700 transition-colors"
                      >
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                        Use These Tags
                      </button>
                    </>
                  )}
                  {tagMode === 'fix' && (
                    <>
                      <button
                        type="button"
                        onClick={() => { setAiTags(null); setAnalyzeError(''); setTagMode(null); setStep('tagging-choice'); }}
                        className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-4 py-2 hover:text-stone-700 transition-colors"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => { applyAiTags(); goToReview(); }}
                        className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2.5 hover:bg-stone-700 transition-colors"
                      >
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                        Fix These Tags
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 4: Review */}
        {step === 'review' && (
          <form onSubmit={handleSubmit} className="px-7 py-5 space-y-5">
            {/* Image thumbnail */}
            <div className="flex items-start gap-4">
              <div className="w-16 h-20 flex-shrink-0 bg-stone-50/50 border border-stone-100 overflow-hidden relative">
                {preview ? (
                  <img src={preview} alt="Preview" className="w-full h-full object-contain object-center" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-stone-100">
                    <ImagePlus className="w-4 h-4 text-stone-300" strokeWidth={1.5} />
                  </div>
                )}
                {!hasImage && (
                  <button
                    type="button"
                    onClick={() => setStep('source')}
                    className="absolute inset-0 bg-stone-900/50 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity"
                  >
                    <span className="text-[9px] text-white tracking-wide">Add Photo</span>
                  </button>
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400">Name *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Piece name *"
                  className="w-full text-[12px] text-stone-700 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 tracking-wide"
                />
                <BrandAutocomplete
                  value={form.brand}
                  onChange={(brand) => setForm((f) => ({ ...f, brand }))}
                  placeholder="Brand (optional)"
                  className="w-full text-[10px] text-stone-500 placeholder-stone-300 border-0 border-b border-stone-50 bg-transparent py-0.5 focus:outline-none focus:border-stone-400"
                />
              </div>
            </div>

            {/* Category & Type */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Category *</label>
                <SelectDropdown
                  value={form.category}
                  onChange={(value) => {
                    const category = value as Category;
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
                  options={[
                    { value: '', label: 'Select category' },
                    ...CATEGORY_OPTIONS.map((category) => ({ value: category, label: getCategoryLabel(category) })),
                  ]}
                  ariaLabel="Category"
                  className="w-full text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Type *</label>
                <SelectDropdown
                  value={form.sub_category}
                  onChange={(subCategory) => {
                    setForm((f) => ({
                      ...f,
                      sub_category: subCategory,
                      pattern: getValidPattern(f.category, subCategory, f.pattern),
                      item_length: getValidItemLength(f.category, subCategory, f.item_length),
                    }));
                  }}
                  options={[
                    { value: '', label: 'Select type' },
                    ...typeOptions.map((type) => ({ value: type, label: type })),
                  ]}
                  ariaLabel="Type"
                  className="w-full text-[11px]"
                />
              </div>
            </div>

            {/* Colors */}
            <div>
              <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-2">Colors</label>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_VALUES.map((c) => {
                  const isSelected = form.colors.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleColor(c)}
                      className={`text-[9px] tracking-wide px-2 py-1 transition-colors ${
                        isSelected
                          ? 'bg-stone-800 text-white'
                          : 'bg-stone-50 text-stone-500 hover:bg-stone-100'
                      } capitalize`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pattern & Fit */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Pattern</label>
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
              {categoryHasFit(form.category) && <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Fit</label>
                <SelectDropdown
                  value={form.fit}
                  onChange={(fit) => setForm((f) => ({ ...f, fit }))}
                  options={[
                    { value: '', label: 'Select fit' },
                    ...FIT_OPTIONS.map((fit) => ({ value: fit, label: fit })),
                  ]}
                  ariaLabel="Fit"
                  capitalizeOptions
                  className="w-full text-[11px]"
                />
              </div>}
            </div>

            {form.category === 'shoes' && (
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Heel Height</label>
                <SelectDropdown
                  value={form.heel_height}
                  onChange={(heelHeight) => setForm((f) => ({ ...f, heel_height: heelHeight }))}
                  options={[
                    { value: '', label: 'Select heel height' },
                    ...HEEL_HEIGHT_OPTIONS.map((height) => ({ value: height, label: height })),
                  ]}
                  ariaLabel="Heel height"
                  capitalizeOptions
                  className="w-full text-[11px]"
                />
              </div>
            )}

            {/* Sleeve Length & Item Length - Conditional by Category */}
            <div className="grid grid-cols-2 gap-4">
              {/* Sleeve Length - only for tops, dresses, knitwear, and jackets/coats */}
              {categoryHasSleeves(form.category) && (
                <div>
                  <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Sleeve Length</label>
                  <SelectDropdown
                    value={sleeveValue}
                    onChange={(sleeveLength) => setForm((f) => ({ ...f, sleeve_length: sleeveLength }))}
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

              {/* Item Length - options depend on category and type */}
              {itemLengthOptions.length > 0 && (
                <div>
                  <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Length</label>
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

            {/* Style & Season */}
            <div className="space-y-4">
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-2">Style</label>
                <div className="space-y-1.5">
                  {STYLE_OPTIONS.map((s) => (
                    <label key={s} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.style.includes(s)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setForm((f) => ({ ...f, style: [...f.style, s] }));
                          } else {
                            setForm((f) => ({ ...f, style: f.style.filter(x => x !== s) }));
                          }
                        }}
                        className="w-3 h-3 border border-stone-200 bg-transparent cursor-pointer"
                      />
                      <span className="text-[11px] text-stone-600 capitalize">{s}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-2">Season</label>
                <div className="space-y-1.5">
                  {SEASON_OPTIONS.map((s) => (
                    <label key={s} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.season.includes(s)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setForm((f) => ({ ...f, season: [...f.season, s] }));
                          } else {
                            setForm((f) => ({ ...f, season: f.season.filter(x => x !== s) }));
                          }
                        }}
                        className="w-3 h-3 border border-stone-200 bg-transparent cursor-pointer"
                      />
                      <span className="text-[11px] text-stone-600 capitalize">{s}</span>
                    </label>
                  ))}
                </div>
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
                onClick={() => { setStep('source'); }}
                className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-4 py-2 hover:text-stone-700 transition-colors"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={saving}
                className="text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2 hover:bg-stone-700 transition-colors disabled:opacity-50"
              >
                {saving ? (
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 border border-white/30 border-t-white rounded-full animate-spin" />
                    Saving
                  </span>
                ) : (
                  'Add to Wardrobe'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
