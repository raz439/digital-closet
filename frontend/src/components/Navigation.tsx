import { Shirt, Layers, Plus, Sparkles } from 'lucide-react';
import { UserMenu } from './UserMenu';

export type View = 'closet' | 'stylist' | 'outfits' | 'archive' | 'settings' | 'admin';

interface NavigationProps {
  activeView: View;
  onViewChange: (view: View) => void;
  onUploadClick: () => void;
}

export function Navigation({ activeView, onViewChange, onUploadClick }: NavigationProps) {
  return (
    <header className="fixed left-0 right-0 top-0 z-50 border-b border-stone-100 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 2xl:max-w-[86vw]">
        {/* Logo */}
        <button
          onClick={() => onViewChange('closet')}
          aria-label="Armoire"
          className="group flex items-center gap-2.5 max-sm:h-10"
        >
          <Shirt
            className="w-4.5 h-4.5 text-stone-500 transition-colors group-hover:text-stone-800"
            strokeWidth={1.5}
          />
          <span className="hidden text-[13px] font-light uppercase tracking-[0.25em] text-stone-600 transition-colors group-hover:text-stone-800 sm:inline">
            Armoire
          </span>
        </button>

        {/* Nav links */}
        <nav className="flex items-center gap-3 sm:gap-6">
          <button
            onClick={() => onViewChange('closet')}
            className={`text-[11px] uppercase tracking-[0.08em] transition-colors duration-200 touch:h-10 max-sm:h-10 sm:tracking-[0.18em] ${
              activeView === 'closet' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            Pieces
          </button>
          <button
            onClick={() => onViewChange('stylist')}
            className={`flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em] transition-colors duration-200 touch:h-10 max-sm:h-10 sm:tracking-[0.18em] ${
              activeView === 'stylist' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            <Sparkles className="hidden h-3 w-3 sm:block" strokeWidth={1.5} />
            Stylist
          </button>
          <button
            onClick={() => onViewChange('outfits')}
            className={`flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em] transition-colors duration-200 touch:h-10 max-sm:h-10 sm:tracking-[0.18em] ${
              activeView === 'outfits' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            <Layers className="hidden h-3 w-3 sm:block" strokeWidth={1.5} />
            Looks
          </button>
        </nav>

        <div className="flex items-center gap-1 sm:gap-3">
          <button
            onClick={onUploadClick}
            aria-label="Add Piece"
            className="flex items-center justify-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-stone-500 transition-colors duration-200 hover:text-stone-800 touch:h-10 max-sm:h-10"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>
              Add<span className="hidden sm:inline"> Piece</span>
            </span>
          </button>
          <UserMenu activeView={activeView} onViewChange={onViewChange} />
        </div>
      </div>
    </header>
  );
}
