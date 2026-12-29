import { useEffect, useRef, useState } from 'react';
import { Activity, Archive, LogOut, Settings, UserRound } from 'lucide-react';
import { useAuth } from '../lib/auth';
import type { View } from './Navigation';

interface UserMenuProps {
  activeView: View;
  onViewChange: (view: View) => void;
}

/**
 * The person icon in the top bar: who is logged in, Archive, Settings and Log out,
 * and Admin for admins.
 */
export function UserMenu({ activeView, onViewChange }: UserMenuProps) {
  const { state, logOut } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const user = state.status === 'signed-in' ? state.user : null;

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const itemClass =
    'flex w-full items-center gap-3 px-4 py-3 text-left text-[12px] tracking-wide text-stone-600 transition-colors hover:bg-stone-50 hover:text-stone-800';

  return (
    <div ref={menuRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        title="Account"
        aria-label="Account"
        aria-expanded={open}
        className={`-mr-2 flex h-10 w-10 items-center justify-center transition-colors duration-200 ${
          open || ['archive', 'settings', 'admin'].includes(activeView)
            ? 'text-stone-800'
            : 'text-stone-500 hover:text-stone-800'
        }`}
      >
        <UserRound className="h-[18px] w-[18px]" strokeWidth={1.5} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-60 max-w-[calc(100vw-2rem)] border border-stone-200 bg-white shadow-[0_16px_40px_rgba(87,83,78,0.12)]">
          {user && (
            <div className="border-b border-stone-100 px-4 py-3">
              {user.full_name && (
                <p className="truncate text-[13px] text-stone-800">{user.full_name}</p>
              )}
              <p className="truncate text-[11px] text-stone-500" title={user.email}>
                {user.email}
              </p>
            </div>
          )}
          {(
            [
              ['archive', 'Archive', Archive],
              ['settings', 'Settings', Settings],
              ...(user?.is_superuser ? [['admin', 'Admin', Activity] as const] : []),
            ] as const
          ).map(([view, label, Icon]) => (
            <button
              key={view}
              type="button"
              onClick={() => {
                setOpen(false);
                onViewChange(view);
              }}
              aria-current={activeView === view ? 'page' : undefined}
              className={itemClass}
            >
              <Icon className="h-4 w-4 text-stone-400" strokeWidth={1.5} />
              {label}
            </button>
          ))}
          <button type="button" onClick={logOut} className={itemClass}>
            <LogOut className="h-4 w-4 text-stone-400" strokeWidth={1.5} />
            Log out
          </button>
        </div>
      )}
    </div>
  );
}
