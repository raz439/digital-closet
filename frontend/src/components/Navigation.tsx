import { useRef } from 'react';
import { Shirt, Layers, Plus } from 'lucide-react';

type View = 'closet' | 'outfits';

interface NavigationProps {
  activeView: View;
  onViewChange: (view: View) => void;
  onUploadClick: () => void;
  onExportClick: () => void;
  onImportClick: (file: File) => void;
}

export function Navigation({ activeView, onViewChange, onUploadClick, onExportClick, onImportClick }: NavigationProps) {
  const importInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-white/90 backdrop-blur-md border-b border-stone-100">
      <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
        {/* Logo */}
        <button
          onClick={() => onViewChange('closet')}
          className="flex items-center gap-2.5 group"
        >
          <Shirt className="w-4.5 h-4.5 text-stone-500 group-hover:text-stone-800 transition-colors" strokeWidth={1.5} />
          <span className="text-[13px] font-light tracking-[0.25em] uppercase text-stone-600 group-hover:text-stone-800 transition-colors">
            My Wardrobe
          </span>
        </button>

        {/* Nav links */}
        <nav className="flex items-center gap-6">
          <button
            onClick={() => onViewChange('closet')}
            className={`text-[11px] tracking-[0.18em] uppercase transition-colors duration-200 ${
              activeView === 'closet'
                ? 'text-stone-800'
                : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            Pieces
          </button>
          <button
            onClick={() => onViewChange('outfits')}
            className={`text-[11px] tracking-[0.18em] uppercase transition-colors duration-200 flex items-center gap-1.5 ${
              activeView === 'outfits'
                ? 'text-stone-800'
                : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            <Layers className="w-3 h-3" strokeWidth={1.5} />
            Looks
          </button>
        </nav>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onExportClick}
            className="text-[10px] tracking-[0.14em] uppercase text-stone-400 hover:text-stone-700 transition-colors duration-200"
          >
            Export
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="text-[10px] tracking-[0.14em] uppercase text-stone-400 hover:text-stone-700 transition-colors duration-200"
          >
            Import
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onImportClick(file);
              event.target.value = '';
            }}
          />
          <button
            onClick={onUploadClick}
            className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 text-[11px] tracking-[0.14em] uppercase transition-colors duration-200"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
            Add Piece
          </button>
        </div>
      </div>
    </header>
  );
}
