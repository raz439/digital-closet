import { useState, useRef } from 'react';
import { X, ImagePlus, Link, Loader2, Check, Sparkles, ExternalLink, Wand2 } from 'lucide-react';
import { Category, Style, Season, ClothingItem, AITags, getCategoryLabel, getTypeOptions, getValidSubCategory, normalizeFit, FIT_OPTIONS, HEEL_HEIGHT_OPTIONS, COLOR_VALUES, getPatternOptions, getValidPattern, getItemLengthOptions, getValidItemLength, categoryHasFit, categoryHasSleeves, getSleeveOptions, getValidSleeveLength } from '../lib/supabase';
import { BrandAutocomplete } from './BrandAutocomplete';
import { ImageEditor } from './ImageEditor';
import { analyzeClothingImage } from '../lib/imageClassifier';
import { compressUploadedImage, processToCatalogImage } from '../lib/imageProcessing';
import { removeImageBackground } from '../lib/backgroundRemoval';
import { predictCategory } from '../lib/categoryPrediction';

interface UploadModalProps {
  onClose: () => void;
  onSave: (item: Omit<ClothingItem, 'id' | 'created_at'>) => Promise<void>;
}

const CATEGORY_OPTIONS: Category[] = ['tops', 'bottoms', 'dresses', 'knitwear', 'jackets-coats', 'shoes', 'bags', 'accessories'];
const STYLE_OPTIONS: Style[] = ['casual', 'basic', 'elegant', 'classic', 'sporty', 'streetwear', 'going out', 'girly', 'romantic', 'minimal', 'business', 'bohemian', 'edgy', 'cozy'];
const SEASON_OPTIONS: Season[] = ['spring', 'summer', 'fall', 'winter', 'all year'];
type Step = 'source' | 'choice' | 'edit' | 'tagging' | 'tagging-choice' | 'review';

const EMPTY_AI_TAGS: AITags = {
  category: '',
  subCategory: '',
  colors: [],
  pattern: '',
  fit: '',
  sleeveLength: '',
  style: '',
  season: '',
};

const PLACEHOLDER_IMAGE = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjI1MCIgdmlld0JveD0iMCAwIDIwMCAyNTAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CiAgPHJlY3Qgd2lkdGg9IjIwMCIgaGVpZ2h0PSIyNTAiIGZpbGw9IiNGNUY1RjQiLz4KICA8cGF0aCBkPSJNNjAgMTAwSDE0MFYxNTBINjBWMTAwWiIgZmlsbD0iI0NENENEQi8+CiAgPHBhdGggZD0iTTg1IDgwSDExNVYxMTBIODVWODBaIiBmaWxsPSIjOTk5OTk5Ii8+CiAgPHRleHQgeD0iMTAwIiB5PSIxNzAiIGZvbnQtZmFtaWx5PSJzYW5zLXNlcmlmIiBmb250LXNpemU9IjEyIiBmaWxsPSIjOTk5OTk5IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5ObyBwaG90byB5ZXQ8L3RleHQ+Cjwvc3ZnPg==';

export function UploadModal({ onClose, onSave }: UploadModalProps) {
  const [step, setStep] = useState<Step>('source');
  const [originalImageUrl, setOriginalImageUrl] = useState<string>('');
  const [form, setForm] = useState({
    name: '',
    category: '' as Category | '',
    color: 'blue',
    style: ['casual'] as Style[],
    season: ['all year'] as Season[],
    image_url: '',
    brand: '',
    notes: '',
    favorite: false,
    user_id: null as string | null,
    sub_category: '',
    colors: [] as string[],
    pattern: 'solid',
    fit: 'regular',
    sleeve_length: 'long sleeve',
    item_length: '',
    heel_height: '',
    product_url: '',
    has_image: false,
  });
  const [preview, setPreview] = useState<string>('');
  const [workingImageUrl, setWorkingImageUrl] = useState<string>('');
  const [processingUpload, setProcessingUpload] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorAnalysisIdRef = useRef(0);
  const colorAnalysisCacheRef = useRef<{ imageUrl: string; result: Promise<AITags> } | null>(null);

  // Product URL reference state
  const [productUrl, setProductUrl] = useState('');
  const [fetchingProduct, setFetchingProduct] = useState(false);
  const [productFetched, setProductFetched] = useState(false);
  const [productHint, setProductHint] = useState('');

  // AI tagging state
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [aiTags, setAiTags] = useState<AITags | null>(null);
  const [tagMode, setTagMode] = useState<'use' | 'fix' | null>(null);

  const hasImage = !!workingImageUrl && workingImageUrl !== PLACEHOLDER_IMAGE;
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
    try {
      const url = await compressUploadedImage(file);
      setOriginalImageUrl(url); // Store original for editing
      setPreview(url);

      let finalImageUrl = url;
      try {
        const isolatedImageUrl = await removeImageBackground(url);
        if (!isolatedImageUrl.startsWith('data:image/')) {
          throw new Error('Background removal returned an unusable image.');
        }
        const processedImage = await processToCatalogImage(isolatedImageUrl);
        if (!processedImage.dataUrl.startsWith('data:image/png')) {
          throw new Error('Transparent image processing returned an unusable image.');
        }
        finalImageUrl = processedImage.dataUrl;
      } catch (backgroundError) {
        console.warn('Automatic background removal failed; using the uploaded image.', backgroundError);
      }

      setPreview(finalImageUrl);
      setWorkingImageUrl(finalImageUrl);
      setForm((f) => ({ ...f, image_url: finalImageUrl, has_image: true }));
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

  // Try to fetch product info (gently, not aggressively)
  const handleFetchProductInfo = async () => {
    if (!productUrl.trim()) return;
    setFetchingProduct(true);
    setProductHint('');

    // Extract domain for display
    let domain = '';
    try {
      const url = new URL(productUrl);
      domain = url.hostname.replace('www.', '');
      setForm((f) => ({ ...f, product_url: productUrl.trim() }));
      setProductHint(`Saved reference from ${domain}`);
    } catch {
      setProductHint('Saved as reference');
      setForm((f) => ({ ...f, product_url: productUrl.trim() }));
    }

    // Try to fetch product data (but don't stress if it fails)
    try {
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/extract-product`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ url: productUrl.trim() }),
      });
      const data = await res.json();

      if (!data.error && data.title) {
        // Success! Pre-fill what we got
        setForm((f) => ({
          ...f,
          name: data.title || f.name,
          brand: data.brand || f.brand,
          notes: f.notes || (data.source ? `From ${data.source}` : f.notes),
        }));
        setProductFetched(true);

        // If we got an image, offer it (but don't force it)
        if (data.image_url) {
          setHint(`Got info from ${domain}. Add your own photo below.`);
        }
      } else {
        // Failed but that's okay
        setHint(`Couldn't fetch details, but saved link for reference. Add your photo below.`);
      }
    } catch {
      // Network error - that's fine, just use as reference
      setHint(`Saved link as reference. Add your photo below.`);
    }

    setFetchingProduct(false);
  };

  const setHint = (message: string) => {
    setProductHint(message);
  };

  const handleAnalyzeImage = async () => {
    if (!form.image_url || form.image_url === PLACEHOLDER_IMAGE) return;
    setAnalyzing(true);
    setAnalyzeError('');
    const [colorResult, categoryResult] = await Promise.allSettled([
      getColorAnalysis(form.image_url),
      predictCategory(form.image_url),
    ]);

    if (colorResult.status === 'rejected') {
      console.warn('Local color detection failed:', colorResult.reason);
    }
    if (categoryResult.status === 'rejected') {
      console.warn('Category prediction failed:', categoryResult.reason);
    }

    if (colorResult.status === 'rejected' && categoryResult.status === 'rejected') {
      setAnalyzeError('Could not analyze image. You can still add tags manually.');
      setAnalyzing(false);
      return;
    }

    const tags = colorResult.status === 'fulfilled' ? colorResult.value : EMPTY_AI_TAGS;
    const category = categoryResult.status === 'fulfilled' ? categoryResult.value.category : tags.category;
    setAiTags({ ...tags, category });
    setAnalyzing(false);
  };

  const applyAiTags = () => {
    if (!aiTags) return;
    const suggestedColors = aiTags.colors.filter((color) => COLOR_VALUES.includes(color));
    setForm((f) => ({
      ...f,
      category: aiTags.category ? aiTags.category as Category : f.category,
      colors: suggestedColors.length > 0 ? suggestedColors : f.colors,
      color: suggestedColors[0] || f.color,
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
    setError('');
    // If we have an image, show tagging choices
    if (hasImage) {
      setStep('tagging-choice');
    } else {
      // Skip to manual tagging for placeholder images
      setStep('review');
    }
  };

  const startAiAnalysis = () => {
    setTagMode('use');
    setStep('tagging');
    handleAnalyzeImage();
  };

  const startFixAiAnalysis = () => {
    setTagMode('fix');
    setStep('tagging');
    setAnalyzeError('');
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
    if (!form.name.trim()) {
      setError('Give this piece a name.');
      return;
    }
    if (!form.category) {
      setError('Choose a category for this piece.');
      return;
    }
    setSaving(true);
    setError('');

    try {
      // Map all form fields to the item
      const itemToSave = {
        name: form.name.trim(),
        category: form.category as Category,
        color: form.colors[0] || 'neutral',
        style: form.style,
        season: form.season,
        image_url: workingImageUrl || form.image_url || '',
        brand: form.brand.trim(),
        notes: form.notes.trim(),
        favorite: form.favorite,
        user_id: form.user_id,
        sub_category: form.sub_category.trim() || undefined,
        colors: form.colors.length > 0 ? form.colors : undefined,
        pattern: patternValue || undefined,
        fit: categoryHasFit(form.category) ? form.fit || undefined : undefined,
        sleeve_length: categoryHasSleeves(form.category) ? sleeveValue || undefined : undefined,
        item_length: itemLengthOptions.length > 0 ? itemLengthValue || undefined : undefined,
        shoe_type: undefined,
        heel_height: form.category === 'shoes' ? form.heel_height || undefined : undefined,
        product_url: form.product_url.trim() || undefined,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-white w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-7 py-5 border-b border-stone-100 sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-[13px] font-light tracking-[0.22em] uppercase text-stone-700">Add a Piece</h2>
            <p className="text-[10px] text-stone-400 mt-0.5 tracking-wide">
              {step === 'source'
                ? 'Add reference & photo'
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
          <div className="px-7 py-5 space-y-5">
            {/* Product URL reference */}
            <div className="space-y-2.5">
              <label className="block text-[10px] tracking-[0.16em] uppercase text-stone-400">Product Page (optional)</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={productUrl}
                  onChange={(e) => { setProductUrl(e.target.value); setProductHint(''); setProductFetched(false); }}
                  placeholder="Paste product link for reference..."
                  className="flex-1 text-[11px] text-stone-700 placeholder-stone-300 border border-stone-200 bg-transparent px-3 py-2 focus:outline-none focus:border-stone-400"
                />
                <button
                  type="button"
                  onClick={handleFetchProductInfo}
                  disabled={fetchingProduct || !productUrl.trim()}
                  className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-4 py-2 hover:bg-stone-700 transition-colors disabled:opacity-40 flex-shrink-0"
                >
                  {fetchingProduct ? (
                    <Loader2 className="w-3 h-3 animate-spin" strokeWidth={1.5} />
                  ) : productFetched ? (
                    <Check className="w-3 h-3" strokeWidth={2} />
                  ) : (
                    <>
                      <Link className="w-3 h-3" strokeWidth={1.5} />
                      Save Link
                    </>
                  )}
                </button>
              </div>
              {productHint && (
                <p className="text-[10px] text-stone-500 flex items-center gap-1.5">
                  <Check className="w-3 h-3 text-emerald-500" strokeWidth={2} />
                  {productHint}
                </p>
              )}
              {form.product_url && (
                <a
                  href={form.product_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[9px] text-stone-400 hover:text-stone-600 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
                  View product page
                </a>
              )}
            </div>

            {/* Divider */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-stone-100" />
              <span className="text-[9px] text-stone-300 tracking-[0.12em] uppercase">add a photo</span>
              <div className="flex-1 h-px bg-stone-100" />
            </div>

            {/* Image upload area */}
            <div>
              <div
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                onClick={() => {
                  if (!processingUpload) fileInputRef.current?.click();
                }}
                className={`relative border border-dashed border-stone-200 transition-colors duration-200 aspect-[3/4] max-h-56 flex items-center justify-center bg-stone-50/30 overflow-hidden ${
                  processingUpload ? 'cursor-wait' : 'cursor-pointer hover:border-stone-400'
                }`}
              >
                {preview ? (
                  <img src={preview} alt="Preview" className="w-full h-full object-contain object-center" />
                ) : (
                  <div className="text-center p-6">
                    <ImagePlus className="w-6 h-6 text-stone-300 mx-auto mb-2" strokeWidth={1} />
                    <p className="text-[10px] text-stone-400 tracking-wide">Drop a photo here or click to browse</p>
                    <p className="text-[9px] text-stone-300 mt-1">You can also add a photo later</p>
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

              <div className="mt-2">
                <input
                  type="url"
                  placeholder="Or paste an image URL directly..."
                  value={form.image_url.startsWith('data:') ? '' : form.image_url}
                  onChange={(e) => {
                    const url = e.target.value;
                    setOriginalImageUrl(url);
                    setWorkingImageUrl(url);
                    setForm((f) => ({ ...f, image_url: url, has_image: !!url }));
                    setPreview(url);
                  }}
                  className="w-full text-[11px] text-stone-600 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-400"
                />
              </div>
            </div>

            {error && (
              <p className="text-[11px] text-rose-500 tracking-wide">{error}</p>
            )}

            {/* Continue */}
            <div className="flex justify-between pt-2">
              {!hasImage && (
                <button
                  type="button"
                  onClick={() => {
                    // Allow continuing without image
                    setPreview(PLACEHOLDER_IMAGE);
                    setWorkingImageUrl(PLACEHOLDER_IMAGE);
                    setForm((f) => ({ ...f, image_url: PLACEHOLDER_IMAGE, has_image: false }));
                    goToReview();
                  }}
                  className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-4 py-2 hover:text-stone-700 transition-colors"
                >
                  Skip Photo
                </button>
              )}
              <div className="flex-1" />
              <button
                type="button"
                onClick={hasImage ? goToChoice : goToTagging}
                disabled={processingUpload}
                className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2.5 hover:bg-stone-700 transition-colors disabled:cursor-wait disabled:opacity-50"
              >
                {hasImage && <Wand2 className="w-3 h-3" strokeWidth={1.5} />}
                {hasImage ? 'Next' : 'Continue'}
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
                onClick={startFixAiAnalysis}
                className="w-full flex items-center justify-start gap-3 text-[11px] tracking-[0.14em] uppercase bg-gradient-to-r from-amber-50 to-amber-50/50 text-stone-700 px-4 py-3 hover:from-amber-100 hover:to-amber-50 transition-colors border border-amber-200 text-left"
              >
                <Wand2 className="w-5 h-5 text-amber-600 flex-shrink-0" strokeWidth={1.5} />
                <div>
                  <div className="font-medium">Fix AI Suggestions</div>
                  <div className="text-[9px] text-stone-500 font-normal tracking-normal">Edit only the fields that need fixing</div>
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

            {/* Product link reference */}
            {form.product_url && (
              <div className="flex items-center gap-2 text-[10px] text-stone-400 bg-stone-50 px-3 py-2">
                <Link className="w-3 h-3" strokeWidth={1.5} />
                <span className="flex-1 truncate">{form.product_url}</span>
                <a
                  href={form.product_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-stone-500 hover:text-stone-700 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
                </a>
              </div>
            )}

            {/* Category & Type */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => {
                    const category = e.target.value as Category;
                    setForm((f) => ({
                      ...f,
                      category,
                      sub_category: getValidSubCategory(category, f.sub_category),
                      pattern: getValidPattern(category, getValidSubCategory(category, f.sub_category), f.pattern),
                      fit: categoryHasFit(category) ? normalizeFit(f.fit) || 'regular' : '',
                      sleeve_length: categoryHasSleeves(category) ? getValidSleeveLength(category, f.sleeve_length) : '',
                      item_length: getValidItemLength(category, getValidSubCategory(category, f.sub_category), f.item_length),
                      heel_height: category === 'shoes' ? f.heel_height : '',
                    }));
                  }}
                  className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
                >
                  <option value="" className="capitalize">Select category</option>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c} className="capitalize">{getCategoryLabel(c)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Type</label>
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
                  className="w-full text-[11px] text-stone-600 placeholder-stone-300 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500"
                >
                  <option value="">Select type</option>
                  {typeOptions.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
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

            {/* Sleeve Length & Item Length - Conditional by Category */}
            <div className="grid grid-cols-2 gap-4">
              {/* Sleeve Length - only for tops, dresses, knitwear, and jackets/coats */}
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

              {/* Item Length - options depend on category and type */}
              {itemLengthOptions.length > 0 && (
                <div>
                  <label className="block text-[9px] tracking-[0.16em] uppercase text-stone-400 mb-1">Length</label>
                  <select
                    value={itemLengthValue}
                    onChange={(e) => setForm((f) => ({ ...f, item_length: e.target.value }))}
                    className="w-full text-[11px] text-stone-600 border-0 border-b border-stone-100 bg-transparent py-1 focus:outline-none focus:border-stone-500 capitalize"
                  >
                    <option value="" className="capitalize">Select length</option>
                    {itemLengthOptions.map((l) => (
                      <option key={l} value={l} className="capitalize">{l}</option>
                    ))}
                  </select>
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
