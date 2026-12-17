import { Category } from '../lib/wardrobe';
import { LookImage } from '../lib/lookImageRendering';
import {
  getDefaultOutfitLayoutForCategory,
  getOutfitCanvasSizeForCategory,
} from '../lib/outfitLayout';
import type { OutfitCanvasLayout } from '../lib/outfitLayout';

export interface LookbookCompositionPiece {
  id: string;
  imageRef: string;
  fallbackImageRef?: string;
  category: Category;
  alt: string;
  isWhite?: boolean;
  layout?: Partial<OutfitCanvasLayout>;
}

export function LookbookComposition({
  pieces,
  mode = 'recommendation',
}: {
  pieces: LookbookCompositionPiece[];
  mode?: 'saved' | 'recommendation';
}) {
  // `isolate` keeps the pieces' z-index inside the card, so they never cover the sticky top bar.
  return (
    <div className="absolute inset-0 isolate">
      {pieces.map((piece, index) => {
        const isWhite = piece.isWhite === true;
        const categoryIndex = pieces
          .slice(0, index)
          .filter((candidate) => candidate.category === piece.category).length;
        const fallback = getDefaultOutfitLayoutForCategory(piece.category, categoryIndex);
        const layout = { ...fallback, ...piece.layout };
        const canvasSize = getOutfitCanvasSizeForCategory(piece.category);
        return (
          <div
            key={piece.id}
            className="absolute"
            style={{
              left: `${layout.x * 100}%`,
              top: `${layout.y * 100}%`,
              width: `${canvasSize.width * layout.scale}%`,
              height: `${canvasSize.height * layout.scale}%`,
              transform: `translate(-50%, -50%) rotate(${layout.rotation}deg)`,
              zIndex: 20 + layout.zIndex,
            }}
          >
            {mode === 'saved' ? (
              <LookImage
                storedUrl={piece.imageRef}
                fallbackStoredUrl={piece.fallbackImageRef}
                isWhite={isWhite}
                alt={piece.alt}
                className={`h-full w-full object-contain object-center ${isWhite ? 'drop-shadow-[0_2px_2px_rgba(68,64,60,0.14)]' : 'drop-shadow-[0_8px_10px_rgba(68,64,60,0.10)]'}`}
              />
            ) : (
              <LookImage
                storedUrl={piece.imageRef}
                fallbackStoredUrl={piece.fallbackImageRef}
                isWhite={isWhite}
                alt={piece.alt}
                className={`h-full w-full object-contain object-center ${isWhite ? 'drop-shadow-[0_2px_2px_rgba(68,64,60,0.14)]' : 'drop-shadow-[0_8px_10px_rgba(68,64,60,0.10)]'}`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
