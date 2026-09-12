import { useState, useRef, useEffect } from 'react';
import { ZoomIn, ZoomOut, RotateCw, Move, Check, RefreshCw, Loader2, Crop } from 'lucide-react';
import {
  processToCatalogImage,
  ImageEditState,
  generateEditPreview,
  ImagePreview,
  strengthenCutoutOpacity,
  CutoutOpacityStrength,
} from '../lib/imageProcessing';
import { BackgroundRemovalMode, removeImageBackgroundByMode } from '../lib/whiteBackgroundRemoval';

interface ImageEditorProps {
  imageSource: string;
  processedCutoutSource?: string;
  backgroundRemovalMode?: BackgroundRemovalMode;
  onSave: (processedImage: string) => void;
  onSkip: () => void;
}

export function ImageEditor({
  imageSource,
  processedCutoutSource,
  backgroundRemovalMode = 'standard',
  onSave,
  onSkip,
}: ImageEditorProps) {
  const [editState, setEditState] = useState<ImageEditState>({
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
  });
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isolatedImageSource, setIsolatedImageSource] = useState<string>('');
  const [opacityStrength, setOpacityStrength] = useState<'normal' | CutoutOpacityStrength>('normal');
  const [strengthenedImageSources, setStrengthenedImageSources] = useState<Partial<Record<CutoutOpacityStrength, string>>>({});
  const [enhancingCutout, setEnhancingCutout] = useState(false);
  const [editPreview, setEditPreview] = useState<ImagePreview | null>(null);
  const [processing, setProcessing] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isCropping, setIsCropping] = useState(false);
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Isolate the image once whenever the source changes.
  useEffect(() => {
    let active = true;
    setProcessing(true);
    setIsolatedImageSource('');
    setStrengthenedImageSources({});
    setOpacityStrength('normal');
    setEditPreview(null);
    setPreviewUrl('');

    if (processedCutoutSource) {
      setIsolatedImageSource(processedCutoutSource);
      return () => {
        active = false;
      };
    }

    removeImageBackgroundByMode(imageSource, backgroundRemovalMode)
      .then(({ dataUrl }) => {
        if (active) setIsolatedImageSource(dataUrl);
      })
      .catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        const cause = error instanceof Error ? (error as Error & { cause?: unknown }).cause : undefined;
        console.error('Background removal failed; using the original image.', { message, cause, error });
        if (active) setIsolatedImageSource(imageSource);
      });

    return () => {
      active = false;
    };
  }, [imageSource, processedCutoutSource, backgroundRemovalMode]);

  const workingImageSource = opacityStrength === 'normal'
    ? isolatedImageSource
    : strengthenedImageSources[opacityStrength] || isolatedImageSource;

  // Re-run only lightweight canvas processing when adjustments change.
  useEffect(() => {
    if (!workingImageSource) return;
    let active = true;
    const timer = setTimeout(() => {
      setProcessing(true);
      Promise.all([
        generateEditPreview(workingImageSource, 400, 520, editState),
        processToCatalogImage(workingImageSource, editState),
      ])
        .then(([nextEditPreview, nextPreview]) => {
          if (!active) return;
          setEditPreview(nextEditPreview);
          setPreviewUrl(nextPreview.dataUrl);
        })
        .catch((error) => {
          console.error('Error processing isolated image:', error);
          if (active) setPreviewUrl(workingImageSource);
        })
        .finally(() => {
          if (active) setProcessing(false);
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [editState, workingImageSource]);

  const handleCutoutStrengthChange = async (strength: 'normal' | CutoutOpacityStrength) => {
    if (strength === opacityStrength) return;
    if (strength === 'normal') {
      setOpacityStrength('normal');
      return;
    }
    if (!isolatedImageSource || enhancingCutout) return;
    if (strengthenedImageSources[strength]) {
      setOpacityStrength(strength);
      return;
    }

    setEnhancingCutout(true);
    try {
      const enhanced = await strengthenCutoutOpacity(isolatedImageSource, strength);
      setStrengthenedImageSources((current) => ({ ...current, [strength]: enhanced }));
      setOpacityStrength(strength);
    } catch (error) {
      console.error('Could not strengthen the cutout:', error);
    } finally {
      setEnhancingCutout(false);
    }
  };

  const handleZoomIn = () => {
    setEditState((prev) => ({ ...prev, zoom: Math.min(prev.zoom + 0.1, 2) }));
  };

  const handleZoomOut = () => {
    setEditState((prev) => ({ ...prev, zoom: Math.max(prev.zoom - 0.1, 0.5) }));
  };

  const handleRotate = () => {
    setEditState((prev) => ({ ...prev, rotation: (prev.rotation + 90) % 360 }));
  };

  const handleReset = () => {
    setEditState({ zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 });
    setOpacityStrength('normal');
    setIsCropping(false);
    setCropStart(null);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isCropping) {
      if (previewContainerRef.current) {
        const rect = previewContainerRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        setCropStart({ x, y });
      }
    } else {
      setIsDragging(true);
      setDragStart({ x: e.clientX - editState.offsetX, y: e.clientY - editState.offsetY });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && !isCropping) {
      const newOffsetX = e.clientX - dragStart.x;
      const newOffsetY = e.clientY - dragStart.y;
      setEditState((prev) => ({
        ...prev,
        offsetX: Math.max(-100, Math.min(100, newOffsetX)),
        offsetY: Math.max(-100, Math.min(100, newOffsetY)),
      }));
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleSave = () => {
    if (previewUrl) {
      onSave(previewUrl);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="text-center">
        <h3 className="text-[11px] font-light tracking-[0.18em] uppercase text-stone-600 mb-1">
          Style Photo
        </h3>
        <p className="text-[10px] text-stone-400 leading-relaxed">
          Adjust the image: crop, zoom, rotate, and center the item on a clean background.
        </p>
      </div>

      {/* Preview area with edit controls */}
      <div className="space-y-3">
        {/* Edit preview */}
        <div
          ref={previewContainerRef}
          className={`relative bg-white border border-stone-200 mx-auto overflow-hidden flex items-center justify-center transition-colors ${
            isCropping ? 'cursor-crosshair' : 'cursor-move'
          }`}
          style={{ width: '400px', height: '520px' }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          {!editPreview && (
            <div className="flex flex-col items-center justify-center">
              <Loader2 className="w-5 h-5 text-stone-400 animate-spin mb-2" strokeWidth={1.5} />
              <p className="text-[9px] text-stone-400">Processing...</p>
            </div>
          )}
          {editPreview && (
            <img
              src={editPreview.dataUrl}
              alt="Edit preview"
              className="w-full h-full object-contain object-center"
            />
          )}

          {/* Grid overlay */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="w-full h-full grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="border border-stone-100/30" />
              ))}
            </div>
          </div>
        </div>

        {/* Final preview */}
        <div className="bg-stone-50 border border-stone-100 p-3 flex items-center justify-center">
          <div style={{ width: '150px', height: '200px' }} className="bg-white border border-stone-200 overflow-hidden flex items-center justify-center">
            {processing ? (
              <Loader2 className="w-4 h-4 text-stone-400 animate-spin" strokeWidth={1.5} />
            ) : previewUrl ? (
              <img
                src={previewUrl}
                alt="Final preview"
                className="w-full h-full object-contain object-center"
              />
            ) : (
              <div className="text-stone-300 text-[9px]">Processing...</div>
            )}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-3">
        <div className="flex items-center justify-between border border-stone-200 px-3 py-2">
          <div>
            <p className="text-[9px] uppercase tracking-[0.14em] text-stone-600">Make More Opaque</p>
            <p className="mt-0.5 text-[9px] text-stone-400">Optional help for light garments</p>
          </div>
          <div className="flex gap-1" role="group" aria-label="Cutout opacity intensity">
            {(['normal', 'stronger', 'max'] as const).map((strength) => (
              <button
                key={strength}
                type="button"
                onClick={() => handleCutoutStrengthChange(strength)}
                disabled={!isolatedImageSource || enhancingCutout}
                aria-pressed={opacityStrength === strength}
                className={`border px-2 py-1.5 text-[9px] uppercase tracking-[0.08em] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  opacityStrength === strength
                    ? 'border-stone-800 bg-stone-800 text-white'
                    : 'border-stone-300 bg-white text-stone-600 hover:border-stone-500'
                }`}
              >
                {enhancingCutout && strength !== 'normal' ? 'Preparing...' : strength}
              </button>
            ))}
          </div>
        </div>

        {/* Button row 1: Zoom and Rotate */}
        <div className="flex items-center justify-center gap-6">
          <div className="flex items-center gap-2">
            <button
              onClick={handleZoomOut}
              className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-stone-600 hover:bg-stone-50 transition-colors"
              title="Zoom out"
            >
              <ZoomOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
            <span className="text-[10px] text-stone-500 w-12 text-center">
              {Math.round(editState.zoom * 100)}%
            </span>
            <button
              onClick={handleZoomIn}
              className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-stone-600 hover:bg-stone-50 transition-colors"
              title="Zoom in"
            >
              <ZoomIn className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="w-px h-6 bg-stone-200" />

          <button
            onClick={handleRotate}
            className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-stone-600 hover:bg-stone-50 transition-colors"
            title="Rotate 90 degrees"
          >
            <RotateCw className="w-4 h-4" strokeWidth={1.5} />
          </button>

          <div className="w-px h-6 bg-stone-200" />

          <button
            onClick={() => setIsCropping(!isCropping)}
            className={`w-8 h-8 flex items-center justify-center transition-colors ${
              isCropping
                ? 'bg-stone-800 text-white'
                : 'text-stone-400 hover:text-stone-600 hover:bg-stone-50'
            }`}
            title="Crop"
          >
            <Crop className="w-4 h-4" strokeWidth={1.5} />
          </button>

          <div className="w-px h-6 bg-stone-200" />

          <button
            onClick={handleReset}
            className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-stone-600 hover:bg-stone-50 transition-colors"
            title="Reset adjustments"
          >
            <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Zoom slider */}
        <div className="px-4">
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.05"
            value={editState.zoom}
            onChange={(e) => setEditState((prev) => ({ ...prev, zoom: parseFloat(e.target.value) }))}
            className="w-full h-1 bg-stone-200 appearance-none cursor-pointer"
            style={{
              background: `linear-gradient(to right, #1c1917 0%, #1c1917 ${((editState.zoom - 0.5) / 1.5) * 100}%, #e7e5e4 ${((editState.zoom - 0.5) / 1.5) * 100}%, #e7e5e4 100%)`,
            }}
          />
        </div>

        {/* Rotation slider */}
        <div className="px-4">
          <div className="flex justify-between mb-1">
            <label className="text-[9px] text-stone-400 uppercase tracking-wide">Rotation</label>
            <span className="text-[9px] text-stone-500">{editState.rotation}°</span>
          </div>
          <input
            type="range"
            min="0"
            max="360"
            step="1"
            value={editState.rotation}
            onChange={(e) => setEditState((prev) => ({ ...prev, rotation: parseInt(e.target.value) }))}
            className="w-full h-1 bg-stone-200 appearance-none cursor-pointer"
            style={{
              background: `linear-gradient(to right, #1c1917 0%, #1c1917 ${(editState.rotation / 360) * 100}%, #e7e5e4 ${(editState.rotation / 360) * 100}%, #e7e5e4 100%)`,
            }}
          />
        </div>

        {/* Position info */}
        {!isCropping && (
          <div className="flex items-center justify-center gap-1 text-stone-400 text-[9px]">
            <Move className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Drag to position</span>
          </div>
        )}

        {isCropping && (
          <div className="flex items-center justify-center gap-1 text-amber-600 text-[9px]">
            <Crop className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Crop mode active (click to apply)</span>
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="flex justify-between pt-3">
        <button
          onClick={onSkip}
          className="text-[10px] tracking-[0.14em] uppercase text-stone-400 px-4 py-2 hover:text-stone-700 transition-colors"
        >
          Skip
        </button>
        <button
          onClick={handleSave}
          disabled={processing || enhancingCutout || !previewUrl}
          className="flex items-center gap-1.5 text-[10px] tracking-[0.14em] uppercase bg-stone-800 text-white px-5 py-2.5 hover:bg-stone-700 transition-colors disabled:opacity-50"
        >
          <Check className="w-3 h-3" strokeWidth={2.5} />
          Apply Style
        </button>
      </div>
    </div>
  );
}
