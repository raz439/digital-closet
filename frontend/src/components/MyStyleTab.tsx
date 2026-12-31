import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import {
  addStylePhoto,
  dayKey,
  deleteStylePhoto,
  downloadStylePhoto,
  fetchLovedLooks,
  fetchWornPhotos,
  updateStylePhoto,
  type StylePhoto,
} from '../lib/stylePhotosApi';

// The backend reads only these; iPhones convert their own format when asked for them.
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

const buttonClass =
  'flex min-h-[44px] items-center justify-center gap-2 border border-stone-800 px-5 text-[13px] transition-colors disabled:opacity-50';
const darkButtonClass = `${buttonClass} bg-stone-800 text-white hover:bg-stone-700`;

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

function dayName(day: string, style: 'short' | 'long'): string {
  if (day === dayKey()) return 'Today';
  // Midday, so the day is the same in every time zone.
  return new Date(`${day}T12:00`).toLocaleDateString(
    'en-US',
    style === 'short' ? { weekday: 'short' } : { weekday: 'long', month: 'long', day: 'numeric' },
  );
}

interface MyStyleTabProps {
  /** Scroll to the loved looks, for someone who came from the taste quiz. */
  startAtLoved: boolean;
  /** Sends an outfit's photo to the photo pipeline; false when it was refused. */
  onFindPieces: (file: File) => Promise<boolean>;
  /** Today's outfit was saved, so there is nothing left to remind about. */
  onTodaySaved: () => void;
}

export function MyStyleTab({ startAtLoved, onFindPieces, onTodaySaved }: MyStyleTabProps) {
  const [week] = useState(() => [6, 5, 4, 3, 2, 1, 0].map(dayKey));
  const [worn, setWorn] = useState<StylePhoto[]>([]);
  const [loved, setLoved] = useState<StylePhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // What is being saved: a day, "loved", or the id of a photo being sent or deleted.
  const [busy, setBusy] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const lovedRef = useRef<HTMLElement>(null);
  const weekRef = useRef<HTMLUListElement>(null);
  const today = worn.find((photo) => photo.day === week[6]);
  const open = worn.find((photo) => photo.id === openId);

  useEffect(() => {
    let active = true;
    Promise.all([fetchWornPhotos(week[0]), fetchLovedLooks()])
      .then(([outfits, looks]) => {
        if (!active) return;
        setWorn(outfits);
        setLoved(looks);
      })
      .catch((loadError) => {
        if (active) setError(`Could not load your photos: ${message(loadError)}`);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [week]);

  useEffect(() => {
    if (loading) return;
    // On a phone the week is wider than the screen; start at today.
    weekRef.current?.scrollTo({ left: weekRef.current.scrollWidth });
    if (startAtLoved) lovedRef.current?.scrollIntoView();
  }, [loading, startAtLoved]);

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    setError('');
    try {
      await action();
    } catch (actionError) {
      setError(message(actionError));
    } finally {
      setBusy(null);
    }
  };

  const addOutfit = (day: string, files: File[]) =>
    run(day, async () => {
      const photo = await addStylePhoto(files[0], day);
      setWorn((current) => [photo, ...current]);
      if (day === week[6]) onTodaySaved();
    });

  const addLoved = (files: File[]) =>
    run('loved', async () => {
      // One at a time, so the photos before a failed one are kept.
      for (const file of files) {
        const photo = await addStylePhoto(file);
        setLoved((current) => [photo, ...current]);
      }
    });

  const remove = (photo: StylePhoto) =>
    run(photo.id, async () => {
      await deleteStylePhoto(photo.id);
      const others = (current: StylePhoto[]) => current.filter(({ id }) => id !== photo.id);
      setWorn(others);
      setLoved(others);
      setOpenId(null);
    });

  const findPieces = (photo: StylePhoto) =>
    run(photo.id, async () => {
      // When the pipeline refuses the photo, its own notice says why.
      if (await onFindPieces(await downloadStylePhoto(photo))) {
        const saved = await updateStylePhoto(photo.id, { sent_to_closet: true });
        setWorn((current) => current.map((other) => (other.id === saved.id ? saved : other)));
      }
      setOpenId(null);
    });

  const saveNote = async (photo: StylePhoto, text: string) => {
    const note = text.trim() || null;
    if (note === photo.note) return;
    try {
      const saved = await updateStylePhoto(photo.id, { note });
      setLoved((current) => current.map((other) => (other.id === saved.id ? saved : other)));
    } catch (noteError) {
      setError(`Could not save your note: ${message(noteError)}`);
    }
  };

  const closetButton = (photo: StylePhoto) =>
    photo.sent_to_closet ? (
      <p>The pieces in this photo were sent to Add Piece.</p>
    ) : (
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void findPieces(photo)}
        className={darkButtonClass}
      >
        {busy === photo.id && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />}
        Add these clothes to my closet
      </button>
    );

  if (loading) {
    return (
      <div className="flex justify-center py-32">
        <Loader2 className="h-5 w-5 animate-spin text-stone-400" strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <div className="text-[13px] leading-relaxed text-stone-600">
      <p role="alert" className={error ? 'mb-6 text-red-700' : ''}>
        {error}
      </p>

      <section>
        <h2 className="text-[30px] font-normal leading-tight text-stone-800">What I wore</h2>
        <p className="mb-6 mt-1.5">
          A photo a day shows us how you really dress. Other users never see your photos.
        </p>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[250px_minmax(0,1fr)] md:gap-10">
          <div className="mx-auto w-full max-w-[250px]">
            {today ? (
              <Photo photo={today} alt="Your outfit today">
                <DeleteButton
                  label="Delete today's photo"
                  disabled={busy !== null}
                  onClick={() => void remove(today)}
                />
              </Photo>
            ) : (
              <DropZone
                label="Add today's outfit"
                busy={busy === week[6]}
                disabled={busy !== null}
                onFiles={(files) => void addOutfit(week[6], files)}
              >
                <span>Add today&apos;s outfit</span>
                <span className="text-[12px] text-stone-500">Take a selfie or choose a photo</span>
              </DropZone>
            )}
          </div>

          <div>
            <div className="text-center md:min-h-[150px] md:text-left">
              <p className="text-[15px] font-medium text-stone-800">
                {today ? 'Saved for today' : 'What are you wearing today?'}
              </p>
              {today ? (
                <div className="flex flex-col items-center gap-4 md:items-start">
                  {!today.sent_to_closet && (
                    <p>Wearing something that is not in your closet yet?</p>
                  )}
                  {closetButton(today)}
                </div>
              ) : (
                <p>A mirror photo that shows the whole outfit works best.</p>
              )}
            </div>

            <h3 className="mb-2.5 mt-6 font-sans text-[11px] font-normal uppercase tracking-[0.16em]">
              This week
            </h3>
            <ul
              ref={weekRef}
              className="-mx-4 grid grid-cols-[repeat(7,72px)] gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid-cols-[repeat(7,minmax(0,92px))] sm:px-0"
            >
              {week.map((day) => {
                const photo = worn.find((other) => other.day === day);
                return (
                  <li key={day} className="text-center text-[12px]">
                    {photo ? (
                      <button
                        type="button"
                        onClick={() => setOpenId(photo.id)}
                        aria-label={`Open ${dayName(day, 'long')}`}
                        className="block w-full transition-opacity hover:opacity-85"
                      >
                        <Photo photo={photo} alt="" />
                      </button>
                    ) : (
                      <DropZone
                        label={`Add a photo for ${dayName(day, 'long')}`}
                        busy={busy === day}
                        disabled={busy !== null}
                        onFiles={(files) => void addOutfit(day, files)}
                      />
                    )}
                    <span className={day === week[6] ? 'font-medium text-stone-800' : ''}>
                      {dayName(day, 'short')}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      <section
        ref={lovedRef}
        className="mt-12 scroll-mt-14 border-t border-stone-100 pt-10 md:mt-16"
      >
        <h2 className="text-[30px] font-normal leading-tight text-stone-800">Looks I love</h2>
        <p className="mb-6 mt-1.5 max-w-[62ch]">
          Pictures from Pinterest or Instagram, or photos of yourself. We learn your taste from
          them. The clothes are not added to your closet.
        </p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-4 md:gap-x-5 md:gap-y-7">
          <DropZone
            label="Add looks you love"
            multiple
            busy={busy === 'loved'}
            disabled={busy !== null}
            onFiles={(files) => void addLoved(files)}
          >
            <span>Add looks</span>
            <span className="text-[12px] text-stone-500">You can choose several at once</span>
          </DropZone>
          {loved.map((photo, index) => (
            <div key={photo.id}>
              <Photo photo={photo} alt={`Look ${index + 1}`}>
                <DeleteButton
                  label={`Delete look ${index + 1}`}
                  disabled={busy !== null}
                  onClick={() => void remove(photo)}
                />
              </Photo>
              <input
                type="text"
                defaultValue={photo.note ?? ''}
                maxLength={500}
                placeholder="What do you love?"
                aria-label={`Note for look ${index + 1}`}
                onBlur={(event) => void saveNote(photo, event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                className="w-full border-0 border-b border-stone-200 bg-transparent py-2 placeholder-stone-500 focus:border-stone-500 focus:outline-none"
              />
            </div>
          ))}
        </div>
      </section>

      {open?.day && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={dayName(open.day, 'long')}
          onKeyDown={(event) => event.key === 'Escape' && setOpenId(null)}
        >
          <div
            className="absolute inset-0 bg-stone-900/40 backdrop-blur-sm"
            onClick={() => setOpenId(null)}
          />
          <div className="relative w-full max-w-[380px] bg-white p-5">
            <div className="mb-2 flex items-center justify-between font-medium text-stone-800">
              {dayName(open.day, 'long')}
              <button
                type="button"
                autoFocus
                onClick={() => setOpenId(null)}
                aria-label="Close"
                className="-mr-3 flex h-11 w-11 items-center justify-center"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <img src={open.image_url} alt="" className="mx-auto max-h-[60dvh] object-contain" />
            <div className="mt-4 flex flex-col gap-2.5">
              {closetButton(open)}
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void remove(open)}
                className={`${buttonClass} hover:bg-stone-50`}
              >
                Delete photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Photo({ photo, alt, children }: { photo: StylePhoto; alt: string; children?: ReactNode }) {
  return (
    <div className="relative aspect-[3/4] overflow-hidden bg-stone-50">
      <img
        src={photo.preview_url}
        alt={alt}
        loading="lazy"
        className="h-full w-full object-cover"
      />
      {children}
    </div>
  );
}

function DeleteButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-stone-700 transition-colors hover:bg-white hover:text-stone-900"
    >
      <X className="h-4 w-4" strokeWidth={1.5} />
    </button>
  );
}

/** A dashed frame that takes photos by choosing or dropping them. */
function DropZone({
  label,
  multiple,
  busy,
  disabled,
  onFiles,
  children,
}: {
  label: string;
  multiple?: boolean;
  busy: boolean;
  disabled: boolean;
  onFiles: (files: File[]) => void;
  children?: ReactNode;
}) {
  const Icon = busy ? Loader2 : Plus;
  const take = (files: FileList | null) => {
    if (files?.length && !disabled) onFiles([...files]);
  };
  return (
    <label
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        take(event.dataTransfer.files);
      }}
      className="relative flex aspect-[3/4] cursor-pointer flex-col items-center justify-center gap-1.5 border border-dashed border-stone-300 bg-stone-50/50 p-2 text-center transition-colors focus-within:border-stone-600 hover:border-stone-500 hover:bg-stone-50"
    >
      <input
        type="file"
        accept={PHOTO_TYPES}
        multiple={multiple}
        disabled={disabled}
        aria-label={label}
        className="sr-only"
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      <Icon
        aria-hidden="true"
        className={`h-5 w-5 text-stone-500 ${busy ? 'animate-spin' : ''}`}
        strokeWidth={1.25}
      />
      {children}
    </label>
  );
}
