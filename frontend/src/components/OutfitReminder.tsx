import { useEffect, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { dayKey, fetchWornPhotos } from '../lib/stylePhotosApi';

// The day on which the user last closed or followed the reminder, in this browser.
const STORAGE_KEY = 'armoire_outfit_reminder';

/** Asks once a day for a photo of today's outfit, until there is one. */
export function OutfitReminder({ userId, onOpen }: { userId: string; onOpen: () => void }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(STORAGE_KEY) === `${userId} ${dayKey()}`) return;
    let active = true;
    fetchWornPhotos(dayKey())
      .then((photos) => active && setShow(photos.length === 0))
      .catch((error) => console.warn('Could not check for a photo of today:', error));
    return () => {
      active = false;
    };
  }, [userId]);

  if (!show) return null;

  const done = () => {
    localStorage.setItem(STORAGE_KEY, `${userId} ${dayKey()}`);
    setShow(false);
  };

  return (
    <div
      role="region"
      aria-label="Reminder"
      className="fixed bottom-4 right-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-3 border border-stone-200 bg-white py-1 pl-4 pr-1 text-[11px] tracking-wide text-stone-600 shadow-lg sm:bottom-5 sm:right-5"
    >
      <Camera className="h-4 w-4 shrink-0 text-stone-500" strokeWidth={1.5} />
      <span>What are you wearing today?</span>
      <button
        type="button"
        onClick={() => {
          done();
          onOpen();
        }}
        className="min-h-[40px] whitespace-nowrap text-[10px] uppercase tracking-[0.14em] text-stone-800 underline underline-offset-4"
      >
        Add a photo
      </button>
      <button
        type="button"
        onClick={done}
        aria-label="Not today"
        className="flex h-10 w-9 items-center justify-center text-stone-400 transition-colors hover:text-stone-700"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}
