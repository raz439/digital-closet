import { AlertCircle, Loader2, Sparkles } from 'lucide-react';
import type { PhotoDrafts } from '../lib/usePhotoDrafts';

interface PhotoStatusProps {
  photoDrafts: PhotoDrafts;
  onOpen: () => void;
  /** Sit higher, above a message box at the bottom of the page. */
  raised: boolean;
  /** A line in the page, instead of a box over its bottom corner. */
  inline: boolean;
}

/** Says on every screen how the uploaded photos are doing, and opens the review window. */
export function PhotoStatus({
  photoDrafts: { photos, drafts },
  onOpen,
  raised,
  inline,
}: PhotoStatusProps) {
  const working = photos.filter((photo) => !photo.problem).length;
  const uploading = photos.filter((photo) => !photo.jobId && !photo.problem).length;
  const failed = photos.length - working;

  let text = '';
  let action = '';
  let Icon = Loader2;
  if (drafts.length > 0) {
    text = drafts.length === 1 ? 'A new piece is ready' : `${drafts.length} new pieces are ready`;
    action = 'Review';
    Icon = Sparkles;
  } else if (failed > 0) {
    text = failed === 1 ? 'A photo did not work' : `${failed} photos did not work`;
    action = 'See why';
    Icon = AlertCircle;
  } else if (uploading > 0) {
    text = uploading === 1 ? 'Uploading your photo' : `Uploading ${uploading} photos`;
    action = 'Details';
  } else if (working > 0) {
    text = working === 1 ? 'Finding pieces in your photo' : `Finding pieces in ${working} photos`;
    action = 'Details';
  }

  return (
    // Always on the page, so screen readers announce each change of the text.
    <div
      role="status"
      className={
        inline
          ? '-mx-4'
          : `fixed right-4 z-40 max-w-[calc(100vw-2rem)] sm:right-5 ${
              raised ? 'bottom-40 sm:bottom-28' : 'bottom-[4.5rem] sm:bottom-5'
            }`
      }
    >
      {text && (
        <button
          type="button"
          onClick={onOpen}
          className={`flex items-center gap-3 px-4 text-stone-600 ${
            inline
              ? 'min-h-10 w-full bg-stone-100 py-2 text-[13px]'
              : 'border border-stone-200 bg-white py-3 text-[11px] tracking-wide shadow-lg transition-colors hover:border-stone-400'
          }`}
        >
          <Icon
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 ${Icon === Loader2 ? 'animate-spin text-stone-400' : ''} ${
              Icon === AlertCircle ? 'text-rose-500' : ''
            }`}
            strokeWidth={1.5}
          />
          <span className={`text-left ${inline ? 'flex-1' : ''}`}>
            {text}
            {Icon !== Loader2 && working > 0 && (
              <span className="block text-[10px] text-stone-400">
                Still working on {working} more photo{working === 1 ? '' : 's'}
              </span>
            )}
          </span>
          <span
            className={`text-stone-800 underline underline-offset-4 ${
              inline ? '' : 'text-[10px] uppercase tracking-[0.14em]'
            }`}
          >
            {action}
          </span>
        </button>
      )}
    </div>
  );
}
