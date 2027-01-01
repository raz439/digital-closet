import { useRef, useState } from 'react';
import { AlertCircle, Check, ImagePlus, Loader2, Pencil, X } from 'lucide-react';
import type { Draft } from '../lib/draftsApi';
import type { ImageInProgress, PhotoDrafts } from '../lib/usePhotoDrafts';
import { COLOR_OPTIONS } from '../lib/wardrobe';
import { EditItemModal } from './EditItemModal';
import { useWears } from '../lib/auth';
import { categoryLabelFor, typeLabelFor } from '../lib/wears';

// The backend reads only these; iPhones convert their own format when asked for them.
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

interface PhotoReviewModalProps {
  photoDrafts: PhotoDrafts;
  onClose: () => void;
  /** Opens the form for one piece, without the pipeline. */
  onAddByHand: () => void;
}

/** Upload photos to the pipeline, then review the pieces it found in them. */
export function PhotoReviewModal({ photoDrafts, onClose, onAddByHand }: PhotoReviewModalProps) {
  const { photos, drafts, newImages, error, upload, dismissPhoto, approve, reject, saveEdits } =
    photoDrafts;
  const [editing, setEditing] = useState<Draft | null>(null);
  const [addingAll, setAddingAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isMakingImage = ({ id }: Draft) => newImages[id] && !newImages[id].problem;
  const complete = drafts.filter((draft) => draft.item.sub_category && !isMakingImage(draft));

  // Closes the window, because the photos are processed in the background and
  // PhotoStatus shows how they are doing.
  const uploadAll = (files: FileList | null) => {
    if (!files?.length) return;
    for (const file of files) void upload(file);
    onClose();
  };

  const addAll = async () => {
    setAddingAll(true);
    await approve(complete.map((draft) => draft.id));
    setAddingAll(false);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[300] flex items-center justify-center"
        role="dialog"
        aria-modal="true"
        aria-label="Add a Piece"
      >
        <div className="absolute inset-0 bg-stone-900/20 backdrop-blur-sm" onClick={onClose} />

        <div className="relative mx-4 max-h-[90dvh] w-full max-w-3xl overflow-y-auto bg-white shadow-xl">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white px-7 py-5">
            <div>
              <h2 className="text-[13px] font-light uppercase tracking-[0.22em] text-stone-700">
                Add a Piece
              </h2>
              <p className="mt-0.5 text-[10px] tracking-wide text-stone-400">
                Upload a photo and keep browsing. We tell you when the pieces are ready
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-stone-300 transition-colors hover:text-stone-600"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="space-y-6 px-7 py-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                uploadAll(event.dataTransfer.files);
              }}
              className="flex w-full flex-col items-center rounded-[4px] border border-dashed border-stone-200 bg-stone-50/40 px-6 py-8 transition-colors hover:border-stone-400 hover:bg-stone-50/70"
            >
              <ImagePlus className="mb-3 h-7 w-7 text-stone-300" strokeWidth={1} />
              <span className="text-[11px] uppercase tracking-[0.14em] text-stone-600">
                Upload a photo
              </span>
              <span className="mt-1.5 text-[10px] tracking-wide text-stone-400">
                One piece or a whole outfit. Click to browse or drag and drop
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={PHOTO_TYPES}
              multiple
              aria-label="Photo to upload"
              className="hidden"
              onChange={(event) => {
                uploadAll(event.target.files);
                event.target.value = '';
              }}
            />

            <p className="text-center text-[10px] tracking-wide text-stone-400">
              Prefer to fill in the details yourself?{' '}
              <button
                type="button"
                onClick={onAddByHand}
                className="text-stone-500 underline underline-offset-2 transition-colors hover:text-stone-800"
              >
                Add one piece by hand
              </button>
            </p>

            {photos.length > 0 && (
              <ul className="space-y-2" aria-live="polite">
                {photos.map(({ key, name, jobId, problem }) => (
                  <li
                    key={key}
                    className="flex items-center gap-3 border border-stone-100 px-4 py-3 text-[11px]"
                  >
                    {problem ? (
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" strokeWidth={1.5} />
                    ) : (
                      <Loader2
                        className="h-4 w-4 shrink-0 animate-spin text-stone-400"
                        strokeWidth={1.5}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-stone-600">{name}</p>
                      <p className={problem ? 'text-rose-500' : 'text-stone-400'}>
                        {problem ??
                          (jobId
                            ? 'Finding your pieces. This can take a few minutes, so feel free to keep browsing.'
                            : 'Uploading…')}
                      </p>
                    </div>
                    {problem && (
                      <button
                        type="button"
                        onClick={() => dismissPhoto(key)}
                        className="text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
                      >
                        Dismiss
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {error && <p className="text-[11px] tracking-wide text-rose-500">{error}</p>}

            {drafts.length > 0 && (
              <section aria-label="Pieces to review">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-[10px] uppercase tracking-[0.16em] text-stone-500">
                    {drafts.length} piece{drafts.length === 1 ? '' : 's'} to review
                  </h3>
                  {complete.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void addAll()}
                      disabled={addingAll}
                      className="text-[10px] uppercase tracking-[0.14em] text-stone-500 underline underline-offset-4 transition-colors hover:text-stone-800 disabled:cursor-wait disabled:opacity-50"
                    >
                      {addingAll ? 'Adding…' : `Add all ${complete.length} to closet`}
                    </button>
                  )}
                </div>
                <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
                  {drafts.map((draft) => (
                    <DraftCard
                      key={draft.id}
                      draft={draft}
                      newImage={newImages[draft.id]}
                      disabled={addingAll}
                      onEdit={() => setEditing(draft)}
                      onMakeImage={() => void photoDrafts.makeImage(draft.id)}
                      onChooseImage={(number) => photoDrafts.chooseImage(draft.id, number)}
                      onApprove={() => approve([draft.id])}
                      onReject={() => reject(draft.id)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {editing && (
        <EditItemModal
          item={editing.item}
          canChangeImage={false}
          onClose={() => setEditing(null)}
          onSave={saveEdits}
        />
      )}
    </>
  );
}

interface DraftCardProps {
  draft: Draft;
  /** Another image that is being made, or that could not be. */
  newImage?: ImageInProgress;
  disabled: boolean;
  onEdit: () => void;
  onMakeImage: () => void;
  onChooseImage: (number: number) => Promise<void>;
  onApprove: () => Promise<void>;
  onReject: () => Promise<void>;
}

function DraftCard({ draft, newImage, disabled, ...actions }: DraftCardProps) {
  const { item, warnings, images, imageNumber, canMakeImage } = draft;
  const wears = useWears();
  const [busy, setBusy] = useState(false);
  const [confirmingReject, setConfirmingReject] = useState(false);
  const makingImage = newImage !== undefined && !newImage.problem;
  const blocked = busy || disabled || makingImage;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    await action();
    setBusy(false);
  };

  return (
    <article className="flex flex-col border border-stone-100" aria-label={item.name}>
      <div className="relative aspect-[3/4] bg-stone-50/50">
        {item.image_url && (
          <img src={item.image_url} alt={item.name} className="h-full w-full object-contain" />
        )}
        <div role="status">
          {makingImage && (
            <p className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/80 px-6 text-center text-[12px] text-stone-600">
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              Making another image. This takes about half a minute
            </p>
          )}
        </div>
      </div>
      {(canMakeImage || images.length > 1) && (
        <div className="flex flex-col items-start gap-2 px-3 pt-3">
          {images.length > 1 && (
            <div role="group" aria-label="Choose an image" className="flex flex-wrap gap-1.5">
              {images.map((url, number) => (
                <button
                  key={url}
                  type="button"
                  aria-label={`Image ${number + 1}`}
                  aria-pressed={number === imageNumber}
                  onClick={() =>
                    number !== imageNumber && void run(() => actions.onChooseImage(number))
                  }
                  disabled={blocked}
                  className={`h-11 w-[33px] border bg-stone-50/50 transition-colors ${
                    number === imageNumber
                      ? 'border-stone-700'
                      : 'border-stone-200 hover:border-stone-400'
                  }`}
                >
                  <img src={url} alt="" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
          )}
          {canMakeImage ? (
            <button
              type="button"
              onClick={actions.onMakeImage}
              disabled={blocked}
              className="text-[12px] text-stone-500 underline underline-offset-2 transition-colors hover:text-stone-800 disabled:opacity-50"
            >
              Make another image
            </button>
          ) : (
            <p className="text-[12px] text-stone-500">No more images for this piece</p>
          )}
          {newImage?.problem && (
            <p role="alert" className="text-[12px] leading-snug text-rose-600">
              {newImage.problem}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] text-stone-700">{item.name}</p>
            <p className="text-[10px] text-stone-400">
              {categoryLabelFor(wears, item.category)}
              {item.sub_category && ` · ${typeLabelFor(wears, item.sub_category)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={actions.onEdit}
            disabled={busy || disabled}
            aria-label={`Edit ${item.name}`}
            className="p-1 text-stone-400 transition-colors hover:text-stone-700 disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] capitalize text-stone-500">
          {COLOR_OPTIONS.filter(({ value }) => item.colors?.includes(value)).map(
            ({ value, hex }) => (
              <span key={value} className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full border border-stone-300"
                  style={{ backgroundColor: hex }}
                />
                {value}
              </span>
            ),
          )}
        </div>

        {warnings.map((warning) => (
          <p key={warning} className="text-[10px] leading-snug text-amber-700">
            {warning}
          </p>
        ))}

        <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-[10px] uppercase tracking-[0.12em]">
          <button
            type="button"
            onClick={() =>
              confirmingReject ? void run(actions.onReject) : setConfirmingReject(true)
            }
            onBlur={() => setConfirmingReject(false)}
            disabled={blocked}
            className={`py-2 transition-colors disabled:opacity-50 ${
              confirmingReject ? 'text-rose-600' : 'text-stone-400 hover:text-stone-700'
            }`}
          >
            {confirmingReject ? 'Reject for good?' : 'Reject'}
          </button>
          {item.sub_category ? (
            <button
              type="button"
              onClick={() => void run(actions.onApprove)}
              disabled={blocked}
              className="flex items-center gap-1.5 bg-stone-800 px-3 py-2 text-white transition-colors hover:bg-stone-700 disabled:cursor-wait disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
              ) : (
                <Check className="h-3 w-3" strokeWidth={2.5} />
              )}
              Add
            </button>
          ) : (
            <button
              type="button"
              onClick={actions.onEdit}
              disabled={blocked}
              className="border border-stone-300 px-3 py-2 text-stone-600 transition-colors hover:border-stone-500 disabled:opacity-50"
            >
              Choose a type
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
