import { JacketsAttributeFields } from './JacketsAttributeFields';
import { useState, useRef } from 'react';
import { X, ImagePlus, Loader2, Check, Sparkles, Wand2 } from 'lucide-react';
import {
  Category,
  Style,
  Season,
  ClothingItem,
  AITags,
  getCategoryLabel,
  getTypeOptions,
  getValidSubCategory,
  normalizeFit,
  normalizeAITags,
  CATEGORY_OPTIONS,
  STYLE_OPTIONS,
  SEASON_OPTIONS,
  getFitOptions,
  getValidFit,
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
} from '../lib/wardrobe';
import { KnitwearAttributeFields } from './KnitwearAttributeFields';
import { ShoeAttributeFields } from './ShoeAttributeFields';
import { DressAttributeFields } from './DressAttributeFields';
import { BottomAttributeFields } from './BottomAttributeFields';
import { TopAttributeFields } from './TopAttributeFields';
import { BrandAutocomplete } from './BrandAutocomplete';
import { prepareUploadedImage } from '../lib/imageProcessing';
import { suggestItem } from '../lib/itemSuggestions';
import { predictColors, type ColorPrediction } from '../lib/colorPrediction';
import { SelectDropdown } from './SelectDropdown';

interface UploadModalProps {
  onClose: () => void;
  onSave: (item: Omit<ClothingItem, 'id' | 'created_at'>) => Promise<void>;
}

type Step = 'source' | 'tagging' | 'tagging-choice' | 'review';

export function UploadModal({ onClose, onSave }: UploadModalProps) {
  const [step, setStep] = useState<Step>('source');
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
    rise: '',
    heel_height: '',
    boot_length: '',
    bag_size: '',
    has_image: false,
  });
  const [preview, setPreview] = useState<string>('');
  const [workingImageUrl, setWorkingImageUrl] = useState<string>('');
  const [processingUpload, setProcessingUpload] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorAnalysisIdRef = useRef(0);
  const aiAnalysisIdRef = useRef(0);
  const colorSelectionRevisionRef = useRef(0);
  const colorPredictionCacheRef = useRef<{
    imageUrl: string;
    result: Promise<ColorPrediction>;
  } | null>(null);
  const [suggestedColorLabels, setSuggestedColorLabels] = useState<string[]>([]);
  const [predictingColors, setPredictingColors] = useState(false);

  // AI tagging state
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [aiTags, setAiTags] = useState<AITags | null>(null);
  const [tagMode, setTagMode] = useState<'use' | 'fix' | null>(null);
  const [aiName, setAiName] = useState('');

  const hasImage = !!workingImageUrl;
  const typeOptions = getTypeOptions(form.category);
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
  const sleeveOptions = getSleeveOptions(form.category, form.sub_category);
  const sleeveValue = hasSleeveLength
    ? getValidSleeveLength(form.category, form.sleeve_length, form.sub_category)
    : '';

  const getColorPrediction = (imageUrl: string): Promise<ColorPrediction> => {
    const cached = colorPredictionCacheRef.current;
    if (cached?.imageUrl === imageUrl) return cached.result;

    const result = predictColors(imageUrl);
    colorPredictionCacheRef.current = { imageUrl, result };
    result.catch(() => {
      if (colorPredictionCacheRef.current?.result === result) {
        colorPredictionCacheRef.current = null;
      }
    });
    return result;
  };

  const applyDetectedColors = async (imageUrl: string) => {
    const analysisId = colorAnalysisIdRef.current + 1;
    colorAnalysisIdRef.current = analysisId;
    const selectionRevision = colorSelectionRevisionRef.current;
    setPredictingColors(true);

    try {
      const prediction = await getColorPrediction(imageUrl);
      if (analysisId !== colorAnalysisIdRef.current) return;
      setSuggestedColorLabels(prediction.labels);
      if (selectionRevision !== colorSelectionRevisionRef.current) return;

      setForm((f) => ({
        ...f,
        colors: f.image_url === imageUrl ? prediction.colors : f.colors,
        color: f.image_url === imageUrl ? prediction.colors[0] : f.color,
      }));
    } catch (err) {
      console.warn(
        'Canonical color prediction failed; manual color selection remains available.',
        err,
      );
    } finally {
      if (analysisId === colorAnalysisIdRef.current) setPredictingColors(false);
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
    aiAnalysisIdRef.current += 1;
    setAnalyzing(false);
    setAnalyzeError('');
    setAiTags(null);
    colorAnalysisIdRef.current += 1;
    colorPredictionCacheRef.current = null;
    setPredictingColors(false);
    setSuggestedColorLabels([]);
    try {
      const finalImageUrl = await prepareUploadedImage(file);
      setPreview(finalImageUrl);
      setWorkingImageUrl(finalImageUrl);
      setForm((f) => ({
        ...f,
        image_url: finalImageUrl,
        has_image: true,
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

  const handleAnalyzeImage = async (imageUrl: string) => {
    const analysisId = aiAnalysisIdRef.current + 1;
    aiAnalysisIdRef.current = analysisId;
    setAnalyzing(true);
    setAnalyzeError('');
    setAiTags(null);
    setAiName('');

    try {
      const suggestions = await suggestItem(imageUrl);
      if (analysisId !== aiAnalysisIdRef.current) return;
      setAiTags(suggestions.tags);
      setAiName(suggestions.name);
    } catch (analysisError) {
      if (analysisId !== aiAnalysisIdRef.current) return;
      console.warn('AI suggestions failed; manual tagging remains available.', analysisError);
      setAnalyzeError('Could not analyze image. You can still add tags manually.');
    } finally {
      if (analysisId === aiAnalysisIdRef.current) setAnalyzing(false);
    }
  };

  const applyAiTags = () => {
    if (!aiTags) return;
    const validatedTags = normalizeAITags(aiTags);
    // These colors replace the separate color prediction, so stop waiting for it.
    colorAnalysisIdRef.current += 1;
    setPredictingColors(false);
    setSuggestedColorLabels([]);
    colorSelectionRevisionRef.current += 1;
    setForm((f) => ({
      ...f,
      name: f.name || aiName,
      category: validatedTags.category as Category | '',
      sub_category: validatedTags.subCategory,
      colors: validatedTags.colors,
      color: validatedTags.colors[0] || '',
      pattern: validatedTags.pattern,
      fit: validatedTags.fit,
      sleeve_length: validatedTags.sleeveLength,
      item_length: validatedTags.itemLength,
      rise: validatedTags.rise || '',
      heel_height: validatedTags.heelHeight || '',
      boot_length: validatedTags.bootLength || '',
      bag_size: validatedTags.bagSize || '',
      style: validatedTags.style ? [validatedTags.style as Style] : [],
      season: validatedTags.season ? [validatedTags.season as Season] : [],
    }));
  };

  const goToTaggingChoice = () => {
    if (!form.image_url) {
      setError('Add a photo of the piece.');
      return;
    }
    setError('');
    setStep('tagging-choice');
  };

  const startAiAnalysis = () => {
    const imageUrl = workingImageUrl || form.image_url || preview;
    setTagMode('use');
    setStep('tagging');
    void handleAnalyzeImage(imageUrl);
  };

  const cancelAiAnalysisAndGoBack = () => {
    aiAnalysisIdRef.current += 1;
    setAnalyzing(false);
    setAiTags(null);
    setAnalyzeError('');
    setTagMode(null);
    setStep('tagging-choice');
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
    if (!getValidSubCategory(form.category, form.sub_category)) {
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
        original_image_url: undefined,
        high_quality_cutout_url: undefined,
        brand: form.brand.trim(),
        notes: form.notes.trim(),
        favorite: form.favorite,
        user_id: form.user_id,
        sub_category: form.sub_category.trim() || undefined,
        colors: form.colors,
        pattern: patternValue || undefined,
        fit: categoryHasFit(form.category) ? fitValue || undefined : undefined,
        rise: riseValue || undefined,
        sleeve_length: hasSleeveLength ? sleeveValue || undefined : undefined,
        item_length: itemLengthOptions.length > 0 ? itemLengthValue || undefined : undefined,
        shoe_type: undefined,
        heel_height: form.category === 'shoes' ? heelHeightValue || undefined : undefined,
        boot_length:
          getValidBootLength(form.category, form.sub_category, form.boot_length) || undefined,
        bag_size: getValidBagSize(form.category, form.sub_category, form.bag_size) || undefined,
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
    colorSelectionRevisionRef.current += 1;
    setForm((f) => ({
      ...f,
      colors: f.colors.includes(color) ? f.colors.filter((c) => c !== color) : [...f.colors, color],
    }));
  };

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center"
      role="dialog"
      aria-modal="true"
    >
      <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative mx-4 max-h-[90dvh] w-full max-w-xl overflow-y-auto bg-white shadow-xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white px-7 py-5">
          <div>
            <h2 className="text-[13px] font-light uppercase tracking-[0.22em] text-stone-700">
              Add a Piece
            </h2>
            <p className="mt-0.5 text-[10px] tracking-wide text-stone-400">
              {step === 'source'
                ? 'Upload your piece'
                : step === 'tagging-choice'
                  ? 'Choose tagging method'
                  : step === 'tagging'
                    ? analyzing
                      ? 'AI is analyzing'
                      : aiTags
                        ? 'AI suggestions'
                        : 'AI analysis unavailable'
                    : 'Review & save'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-stone-300 transition-colors hover:text-stone-600"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Step 1: Source */}
        {step === 'source' && (
          <div className="space-y-5 px-7 py-6">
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
                  <img
                    src={preview}
                    alt="Preview"
                    className="h-full w-full object-contain object-center"
                  />
                ) : (
                  <div className="px-8 text-center">
                    <ImagePlus className="mx-auto mb-4 h-9 w-9 text-stone-300" strokeWidth={1} />
                    <p className="text-[11px] uppercase tracking-[0.14em] text-stone-600">
                      Upload a photo
                    </p>
                    <p className="mt-2 text-[10px] tracking-wide text-stone-400">
                      Click to browse or drag and drop
                    </p>
                    <p className="mt-1 text-[9px] text-stone-300">One image is required</p>
                  </div>
                )}
                {processingUpload && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-[1px]">
                    <Loader2
                      className="mb-2 h-5 w-5 animate-spin text-stone-500"
                      strokeWidth={1.5}
                    />
                    <p className="text-[9px] uppercase tracking-[0.12em] text-stone-500">
                      Preparing photo
                    </p>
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
            </div>

            {error && <p className="text-[11px] tracking-wide text-rose-500">{error}</p>}

            {/* Continue */}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={goToTaggingChoice}
                disabled={processingUpload || !hasImage}
                className="flex items-center gap-1.5 bg-stone-800 px-5 py-2.5 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Wand2 className="h-3 w-3" strokeWidth={1.5} />
                Next
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Tagging Choice */}
        {step === 'tagging-choice' && (
          <div className="space-y-6 px-7 py-6">
            <div className="flex justify-center">
              <div className="h-40 w-32 overflow-hidden border border-stone-100 bg-stone-50/50">
                <img
                  src={preview}
                  alt="Preview"
                  className="h-full w-full object-contain object-center"
                />
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-center text-[11px] text-stone-600">
                How would you like to tag this item?
              </p>

              <button
                type="button"
                onClick={startAiAnalysis}
                className="flex w-full items-center justify-start gap-3 border border-blue-200 bg-gradient-to-r from-blue-50 to-blue-50/50 px-4 py-3 text-left text-[11px] uppercase tracking-[0.14em] text-stone-700 transition-colors hover:from-blue-100 hover:to-blue-50"
              >
                <Sparkles className="h-5 w-5 flex-shrink-0 text-blue-600" strokeWidth={1.5} />
                <div>
                  <div className="font-medium">Use AI Suggestions</div>
                  <div className="text-[9px] font-normal tracking-normal text-stone-500">
                    Review AI tags before saving
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={startManualTag}
                className="flex w-full items-center justify-start gap-3 border border-stone-200 bg-stone-100 px-4 py-3 text-left text-[11px] uppercase tracking-[0.14em] text-stone-700 transition-colors hover:bg-stone-200"
              >
                <ImagePlus className="h-5 w-5 flex-shrink-0 text-stone-600" strokeWidth={1.5} />
                <div>
                  <div className="font-medium">Manual Tag</div>
                  <div className="text-[9px] font-normal tracking-normal text-stone-500">
                    Fill in all details yourself
                  </div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Step 4: AI Tagging */}
        {step === 'tagging' && (
          <div className="space-y-6 px-7 py-6">
            {/* Image preview */}
            <div className="flex justify-center">
              <div className="h-40 w-32 overflow-hidden border border-stone-100 bg-stone-50/50">
                <img
                  src={preview}
                  alt="Preview"
                  className="h-full w-full object-contain object-center"
                />
              </div>
            </div>

            {analyzing && (
              <div className="space-y-3 text-center">
                <div className="flex justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-stone-400" strokeWidth={1.5} />
                </div>
                <p className="text-[11px] tracking-wide text-stone-500">
                  Analyzing your clothing item...
                </p>
                <p className="text-[9px] text-stone-300">
                  Identifying category, style, colors, and more. This can take up to a minute.
                </p>
              </div>
            )}

            {analyzeError && !aiTags && (
              <div className="space-y-4 text-center">
                <p className="text-[11px] text-stone-500">{analyzeError}</p>
                <p className="text-[10px] text-stone-400">
                  You can add tags manually in the next step.
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={cancelAiAnalysisAndGoBack}
                    className="border border-stone-200 px-5 py-2.5 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={startManualTag}
                    className="bg-stone-800 px-5 py-2.5 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700"
                  >
                    Continue Manually
                  </button>
                </div>
              </div>
            )}

            {aiTags && (
              <div className="space-y-4">
                <div className="flex items-center justify-center gap-2 text-stone-500">
                  <Sparkles className="h-4 w-4" strokeWidth={1.5} />
                  <span className="text-[10px] uppercase tracking-[0.16em]">AI Suggestions</span>
                </div>

                {/* AI Tags preview */}
                <div className="space-y-3 border border-stone-100 bg-stone-50/50 p-4">
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[10px]">
                    {aiName && (
                      <div className="col-span-2">
                        <span className="text-stone-400">Name:</span>{' '}
                        <span className="text-stone-700">{aiName}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-stone-400">Category:</span>{' '}
                      <span className="capitalize text-stone-700">
                        {getCategoryLabel(aiTags.category)}
                      </span>
                    </div>
                    {aiTags.subCategory && (
                      <div>
                        <span className="text-stone-400">Type:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.subCategory}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-stone-400">Colors:</span>{' '}
                      <span className="capitalize text-stone-700">{aiTags.colors.join(', ')}</span>
                    </div>
                    <div>
                      <span className="text-stone-400">Pattern:</span>{' '}
                      <span className="capitalize text-stone-700">{aiTags.pattern}</span>
                    </div>
                    <div>
                      <span className="text-stone-400">Fit:</span>{' '}
                      <span className="capitalize text-stone-700">{aiTags.fit}</span>
                    </div>
                    {aiTags.sleeveLength && (
                      <div>
                        <span className="text-stone-400">Sleeve:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.sleeveLength}</span>
                      </div>
                    )}
                    {aiTags.rise && (
                      <div>
                        <span className="text-stone-400">Rise:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.rise}</span>
                      </div>
                    )}
                    {aiTags.heelHeight && (
                      <div>
                        <span className="text-stone-400">Heel:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.heelHeight}</span>
                      </div>
                    )}
                    {aiTags.bootLength && (
                      <div>
                        <span className="text-stone-400">Boot length:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.bootLength}</span>
                      </div>
                    )}
                    {aiTags.bagSize && (
                      <div>
                        <span className="text-stone-400">Size:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.bagSize}</span>
                      </div>
                    )}
                    {aiTags.itemLength && (
                      <div>
                        <span className="text-stone-400">Length:</span>{' '}
                        <span className="capitalize text-stone-700">{aiTags.itemLength}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-stone-400">Style:</span>{' '}
                      <span className="capitalize text-stone-700">{aiTags.style}</span>
                    </div>
                    <div>
                      <span className="text-stone-400">Season:</span>{' '}
                      <span className="capitalize text-stone-700">{aiTags.season}</span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-center gap-3 pt-2">
                  {tagMode === 'use' && (
                    <>
                      <button
                        type="button"
                        onClick={cancelAiAnalysisAndGoBack}
                        className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          applyAiTags();
                          goToReview();
                        }}
                        disabled={analyzing}
                        className="flex items-center gap-1.5 bg-stone-800 px-5 py-2.5 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 disabled:cursor-wait disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" strokeWidth={2.5} />
                        Use These Tags
                      </button>
                    </>
                  )}
                  {tagMode === 'fix' && (
                    <>
                      <button
                        type="button"
                        onClick={cancelAiAnalysisAndGoBack}
                        className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          applyAiTags();
                          goToReview();
                        }}
                        disabled={analyzing}
                        className="flex items-center gap-1.5 bg-stone-800 px-5 py-2.5 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 disabled:cursor-wait disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" strokeWidth={2.5} />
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
          <form onSubmit={handleSubmit} className="space-y-5 px-7 py-5">
            {/* Image thumbnail */}
            <div className="flex items-start gap-4">
              <div className="relative h-20 w-16 flex-shrink-0 overflow-hidden border border-stone-100 bg-stone-50/50">
                {preview ? (
                  <img
                    src={preview}
                    alt="Preview"
                    className="h-full w-full object-contain object-center"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-stone-100">
                    <ImagePlus className="h-4 w-4 text-stone-300" strokeWidth={1.5} />
                  </div>
                )}
                {!hasImage && (
                  <button
                    type="button"
                    onClick={() => setStep('source')}
                    className="absolute inset-0 flex items-center justify-center bg-stone-900/50 opacity-0 transition-opacity hover:opacity-100 touch:opacity-100"
                  >
                    <span className="text-[9px] tracking-wide text-white">Add Photo</span>
                  </button>
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <label className="block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                  Name *
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Piece name *"
                  className="w-full border-0 border-b border-stone-100 bg-transparent py-1 text-[12px] tracking-wide text-stone-700 placeholder-stone-300 focus:border-stone-500 focus:outline-none"
                />
                <BrandAutocomplete
                  value={form.brand}
                  onChange={(brand) => setForm((f) => ({ ...f, brand }))}
                  placeholder="Brand (optional)"
                  className="w-full border-0 border-b border-stone-50 bg-transparent py-0.5 text-[10px] text-stone-500 placeholder-stone-300 focus:border-stone-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Category & Type */}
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
                          ? (normalizeFit(f.fit) ?? '')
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
                  options={[
                    { value: '', label: 'Select category' },
                    ...CATEGORY_OPTIONS.map((category) => ({
                      value: category,
                      label: getCategoryLabel(category),
                    })),
                  ]}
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
                      fit: ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats'].includes(
                        f.category,
                      )
                        ? getValidFit(f.category, subCategory, f.fit || '')
                        : f.fit,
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
                    ...typeOptions.map((type) => ({ value: type, label: type })),
                  ]}
                  ariaLabel="Type"
                  className="w-full text-[11px]"
                />
              </div>
            </div>

            {/* Colors */}
            <div>
              <label className="mb-2 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                Colors
              </label>
              {form.category !== 'tops' && predictingColors && (
                <p className="mb-2 text-[9px] text-stone-400">AI is checking the garment colors…</p>
              )}
              {form.category !== 'tops' && !predictingColors && suggestedColorLabels.length > 0 && (
                <p className="mb-2 text-[9px] text-stone-400">
                  AI suggested:{' '}
                  <span className="text-stone-600">{suggestedColorLabels.join(', ')}</span>
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {COLOR_OPTIONS.map(({ value: c, hex }) => {
                  const isSelected = form.colors.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleColor(c)}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 text-[9px] tracking-wide transition-colors ${
                        isSelected
                          ? 'bg-stone-800 text-white'
                          : 'bg-stone-50 text-stone-500 hover:bg-stone-100'
                      } capitalize`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full border border-stone-300"
                        style={{ backgroundColor: hex }}
                      />
                      {c}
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
              />
            ) : form.category === 'bottoms' ? (
              <BottomAttributeFields
                category={form.category}
                subCategory={form.sub_category}
                fit={fitValue}
                itemLength={itemLengthValue}
                rise={riseValue}
                pattern={patternValue}
                onFitChange={(fit) => setForm((f) => ({ ...f, fit }))}
                onLengthChange={(item_length) => setForm((f) => ({ ...f, item_length }))}
                onRiseChange={(rise) => setForm((f) => ({ ...f, rise }))}
                onPatternChange={(pattern) => setForm((f) => ({ ...f, pattern }))}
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
                  {patternOptions.length > 0 && (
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
                  )}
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

                {/* Sleeve Length & Item Length - Conditional by Category */}
                <div className="grid grid-cols-2 gap-4">
                  {/* Sleeve Length - only for tops, dresses, knitwear, and jackets/coats */}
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

                  {/* Item Length - options depend on category and type */}
                  {itemLengthOptions.length > 0 && (
                    <div>
                      <label className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                        Length
                      </label>
                      <SelectDropdown
                        value={itemLengthValue}
                        onChange={(itemLength) =>
                          setForm((f) => ({ ...f, item_length: itemLength }))
                        }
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

            {/* Style & Season */}
            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-[9px] uppercase tracking-[0.16em] text-stone-400">
                  Style
                </label>
                <div className="space-y-1.5">
                  {STYLE_OPTIONS.map((s) => (
                    <label key={s} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.style.includes(s)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setForm((f) => ({ ...f, style: [...f.style, s] }));
                          } else {
                            setForm((f) => ({ ...f, style: f.style.filter((x) => x !== s) }));
                          }
                        }}
                        className="h-3 w-3 cursor-pointer border border-stone-200 bg-transparent"
                      />
                      <span className="text-[11px] capitalize text-stone-600">{s}</span>
                    </label>
                  ))}
                </div>
              </div>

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
                        onChange={(e) => {
                          if (e.target.checked) {
                            setForm((f) => ({
                              ...f,
                              season:
                                s === 'all year'
                                  ? [s]
                                  : [...f.season.filter((x) => x !== 'all year'), s],
                            }));
                          } else {
                            setForm((f) => ({ ...f, season: f.season.filter((x) => x !== s) }));
                          }
                        }}
                        className="h-3 w-3 cursor-pointer border border-stone-200 bg-transparent"
                      />
                      <span className="text-[11px] capitalize text-stone-600">{s}</span>
                    </label>
                  ))}
                </div>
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
                onClick={() => {
                  setStep('source');
                }}
                className="px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={saving}
                className="bg-stone-800 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-stone-700 disabled:opacity-50"
              >
                {saving ? (
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 animate-spin rounded-full border border-white/30 border-t-white" />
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
