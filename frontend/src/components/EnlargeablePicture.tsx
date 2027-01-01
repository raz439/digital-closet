import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { X } from 'lucide-react';

const ZOOM = 2.5;

interface PictureProps {
  url: string;
  /** What the picture shows. It is also the title of the large view. */
  name: string;
}

/** A picture that opens on the whole screen when it is pressed. */
export function EnlargeablePicture({ url, name, className }: PictureProps & { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={`Enlarge: ${name}`}
        onClick={() => setOpen(true)}
        className={`block cursor-zoom-in ${className}`}
      >
        <img src={url} alt="" className="h-full w-full bg-stone-50 object-contain" />
      </button>
      {open && <LargePicture url={url} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

function LargePicture({ url, name, onClose }: PictureProps & { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const pictureRef = useRef<HTMLButtonElement>(null);
  // Width divided by height, known once the picture has loaded.
  const [ratio, setRatio] = useState<number | null>(null);
  // The point that was pressed to zoom in, as a share of the width and the height.
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    // The browser keeps the focus inside, and Escape closes the dialog.
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
    const page = document.documentElement;
    page.style.overflow = 'hidden';
    return () => {
      page.style.overflow = '';
    };
  }, []);

  // Keep the pressed point in the middle of the screen.
  useLayoutEffect(() => {
    const area = areaRef.current;
    const picture = pictureRef.current;
    if (!point || !area || !picture) return;
    area.scrollTo(
      picture.offsetLeft + point.x * picture.offsetWidth - area.clientWidth / 2,
      picture.offsetTop + point.y * picture.offsetHeight - area.clientHeight / 2,
    );
  }, [point]);

  const toggleZoom = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    // The keyboard presses no point, so it zooms in on the middle.
    const pressed = event.detail > 0;
    const x = pressed ? (event.clientX - box.left) / box.width : 0.5;
    const y = pressed ? (event.clientY - box.top) / box.height : 0.5;
    setPoint(point ? null : { x, y });
  };

  // Also gives the focus back to the small picture.
  const close = () => dialogRef.current?.close();
  const scale = point ? ZOOM : 1;
  return (
    <dialog
      ref={dialogRef}
      aria-label={name}
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-white p-0 text-stone-700 open:flex"
    >
      <div className="flex shrink-0 items-center justify-between gap-4 py-2 pl-6 pr-3">
        <p className="min-w-0 truncate text-sm">{name}</p>
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          className="flex h-10 w-10 shrink-0 items-center justify-center text-stone-500 transition-colors hover:text-stone-800"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>
      </div>
      {/* Pressing next to the picture closes it. */}
      <div
        ref={areaRef}
        onClick={(event) => event.target === event.currentTarget && close()}
        className="relative flex min-h-0 flex-1 overflow-auto overscroll-contain bg-stone-50 [container-type:size]"
      >
        <button
          ref={pictureRef}
          type="button"
          aria-label={point ? 'Show the whole picture' : 'Zoom in'}
          onClick={toggleZoom}
          className={`m-auto shrink-0 ${point ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
          // As large as fits, also for a small picture.
          style={
            ratio === null
              ? { visibility: 'hidden' }
              : {
                  width: `calc(${scale} * min(100cqw, 100cqh * ${ratio}))`,
                  aspectRatio: ratio,
                }
          }
        >
          <img
            src={url}
            alt={name}
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
              setRatio(naturalWidth / naturalHeight || 1)
            }
            className="block h-full w-full"
          />
        </button>
      </div>
    </dialog>
  );
}
