import { useRef } from 'react';
import { Shirt, Layers, Plus, LogOut } from 'lucide-react';
import { useAuth } from '../lib/auth';

type View = 'closet' | 'outfits';

interface NavigationProps {
  activeView: View;
  onViewChange: (view: View) => void;
  onUploadClick: () => void;
  onExportClick: () => void;
  onImportClick: (file: File) => void;
}

export function Navigation({
  activeView,
  onViewChange,
  onUploadClick,
  onExportClick,
  onImportClick,
}: NavigationProps) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const { state, logOut } = useAuth();
  const userEmail = state.status === 'signed-in' ? state.user.email : '';

  return (
    <header className="fixed left-0 right-0 top-0 z-50 border-b border-stone-100 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
        {/* Logo */}
        <button onClick={() => onViewChange('closet')} className="group flex items-center gap-2.5">
          <Shirt
            className="w-4.5 h-4.5 text-stone-500 transition-colors group-hover:text-stone-800"
            strokeWidth={1.5}
          />
          <span className="text-[13px] font-light uppercase tracking-[0.25em] text-stone-600 transition-colors group-hover:text-stone-800">
            My Wardrobe
          </span>
        </button>

        {/* Nav links */}
        <nav className="flex items-center gap-6">
          <button
            onClick={() => onViewChange('closet')}
            className={`text-[11px] uppercase tracking-[0.18em] transition-colors duration-200 ${
              activeView === 'closet' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            Pieces
          </button>
          <button
            onClick={() => onViewChange('outfits')}
            className={`flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] transition-colors duration-200 ${
              activeView === 'outfits' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            <Layers className="h-3 w-3" strokeWidth={1.5} />
            Looks
          </button>
        </nav>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onExportClick}
            className="text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors duration-200 hover:text-stone-700"
          >
            Export
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors duration-200 hover:text-stone-700"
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
            className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-stone-500 transition-colors duration-200 hover:text-stone-800"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            Add Piece
          </button>
          <button
            type="button"
            onClick={logOut}
            title={userEmail ? `Log out ${userEmail}` : 'Log out'}
            aria-label="Log out"
            className="text-stone-400 transition-colors duration-200 hover:text-stone-700"
          >
            <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </header>
  );
}
