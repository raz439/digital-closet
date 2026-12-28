import { Shirt, Layers, Plus, Settings, LogOut } from 'lucide-react';
import { useAuth } from '../lib/auth';

export type View = 'closet' | 'outfits' | 'settings';

interface NavigationProps {
  activeView: View;
  onViewChange: (view: View) => void;
  onUploadClick: () => void;
}

export function Navigation({ activeView, onViewChange, onUploadClick }: NavigationProps) {
  const { state, logOut } = useAuth();
  const userEmail = state.status === 'signed-in' ? state.user.email : '';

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
        <nav className="flex items-center gap-4 sm:gap-6">
          <button
            onClick={() => onViewChange('closet')}
            className={`text-[11px] uppercase tracking-[0.18em] transition-colors duration-200 touch:h-10 max-sm:h-10 ${
              activeView === 'closet' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            Pieces
          </button>
          <button
            onClick={() => onViewChange('outfits')}
            className={`flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] transition-colors duration-200 touch:h-10 max-sm:h-10 ${
              activeView === 'outfits' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'
            }`}
          >
            <Layers className="hidden h-3 w-3 sm:block" strokeWidth={1.5} />
            Looks
          </button>
        </nav>

        <div className="flex items-center sm:gap-4 touch:sm:gap-1">
          <button
            onClick={onUploadClick}
            aria-label="Add Piece"
            className="flex items-center justify-center gap-1.5 text-[11px] uppercase tracking-[0.14em] text-stone-500 transition-colors duration-200 hover:text-stone-800 touch:h-10 max-sm:h-10 max-sm:w-10"
          >
            <Plus className="h-4 w-4 sm:h-3.5 sm:w-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Add Piece</span>
          </button>
          <button
            type="button"
            onClick={() => onViewChange('settings')}
            title="Settings"
            aria-label="Settings"
            aria-current={activeView === 'settings' ? 'page' : undefined}
            className={`flex items-center justify-center transition-colors duration-200 touch:h-10 touch:w-10 max-sm:h-10 max-sm:w-10 ${
              activeView === 'settings' ? 'text-stone-800' : 'text-stone-400 hover:text-stone-700'
            }`}
          >
            <Settings className="h-4 w-4 sm:h-3.5 sm:w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={logOut}
            title={userEmail ? `Log out ${userEmail}` : 'Log out'}
            aria-label="Log out"
            className="flex items-center justify-center text-stone-400 transition-colors duration-200 hover:text-stone-700 touch:h-10 touch:w-10 max-sm:h-10 max-sm:w-10"
          >
            <LogOut className="h-4 w-4 sm:h-3.5 sm:w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </header>
  );
}
