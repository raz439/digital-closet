import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  foundNames,
  formatCost,
  formatMoment,
  formatSeconds,
  modelLabel,
  photoResult,
  REVIEW_LABEL,
  stepCost,
  stepKind,
  stepLabel,
  TONE_CLASS,
  type AdminGarment,
  type AdminPhotoDetail,
  type AdminStep,
} from '../lib/adminApi';
import { replaceHash } from '../lib/useHash';
import { getCategoryLabel, normalizeCategory } from '../lib/wardrobe';
import { EnlargeablePicture } from './EnlargeablePicture';

const actionClass =
  'min-h-8 text-sm text-stone-600 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-stone-800 disabled:text-stone-400 disabled:no-underline';
const rowClass =
  'grid min-h-11 w-full grid-cols-[18px_minmax(0,1fr)_76px_56px] items-center gap-x-2 px-1.5 py-1.5 text-left sm:min-h-9 sm:grid-cols-[20px_minmax(0,1fr)_124px_64px_72px_56px] sm:gap-x-2.5 sm:px-2.5 sm:py-1';
const numberClass = 'whitespace-nowrap text-right tabular-nums';
const headingClass = 'mb-2.5 font-sans text-sm font-medium text-stone-800';
const codeClass =
  'overflow-auto whitespace-pre-wrap break-words bg-stone-50 px-3.5 py-3 font-mono text-xs leading-relaxed text-stone-700';

interface AdminPhotoStepsProps {
  photo: AdminPhotoDetail;
  /** The step to show, from 1; 0 is the whole photo. */
  selected: number;
}

/** One photo: every step in order, and next to it the details of the chosen one. */
export function AdminPhotoSteps({ photo, selected }: AdminPhotoStepsProps) {
  const { steps } = photo;
  const current = selected <= steps.length ? selected : 0;
  const panelRef = useRef<HTMLElement>(null);
  const { label, tone } = photoResult(photo);

  const select = (step: number) => {
    replaceHash(`admin/photo/${photo.id}${step ? `/${step}` : ''}`);
    // Narrow screens show the details below the list.
    if (window.innerWidth < 1024) panelRef.current?.scrollIntoView();
  };

  return (
    <div className="text-sm text-stone-700">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <div>
          <h1 className="text-2xl font-light tracking-wide text-stone-800">
            {photo.garments.map((garment) => garment.name).join(', ') || 'Photo'}
          </h1>
          <p className="mt-1 text-xs text-stone-500">
            Uploaded by {photo.owner}, {formatMoment(photo.created_at)}.{' '}
            <span className={TONE_CLASS[tone]}>{label}</span>
          </p>
        </div>
        {photo.seconds !== null && (
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            {[
              ['Total time', formatSeconds(photo.seconds)],
              ['Total cost', formatCost(photo.cost_usd ?? 0)],
              ['AI calls', photo.ai_calls],
            ].map(([name, value]) => (
              <div key={name}>
                <dt className="text-xs text-stone-500">{name}</dt>
                <dd className="mt-0.5 text-xl font-light tabular-nums text-stone-800">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <StepList photo={photo} current={current} onSelect={select} />
        <section
          ref={panelRef}
          aria-label="The selected step"
          className="scroll-mt-[72px] border border-stone-200 lg:sticky lg:top-[72px] lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto"
        >
          <div className="flex min-h-8 items-center justify-between gap-4 px-6 pt-3.5">
            <span className="text-xs text-stone-500">
              {current ? `Step ${current} of ${steps.length}` : `All ${steps.length} steps`}
            </span>
            <span className="flex gap-5">
              <button
                type="button"
                disabled={current === 0}
                onClick={() => select(current - 1)}
                className={actionClass}
              >
                Previous
              </button>
              <button
                type="button"
                disabled={current === steps.length}
                onClick={() => select(current + 1)}
                className={actionClass}
              >
                Next
              </button>
            </span>
          </div>
          {current ? (
            <StepDetails key={current} photo={photo} number={current} />
          ) : (
            <WholePhoto photo={photo} onSelect={select} />
          )}
        </section>
      </div>
    </div>
  );
}

/** When the step started, in seconds after the photo's first step. */
function startOf(step: AdminStep, steps: AdminStep[]): number {
  return (Date.parse(step.started_at) - Date.parse(steps[0].started_at)) / 1000;
}

/** The index of the try's step that ended last; -1 without steps. The garments of a photo
 * overlap in time, so it is not always the last one in the list. */
function lastToEnd(steps: AdminStep[], attempt: number): number {
  const end = (step: AdminStep) => startOf(step, steps) + step.seconds;
  return steps.reduce(
    (last, step, index) =>
      step.attempt === attempt && (last === -1 || end(step) >= end(steps[last])) ? index : last,
    -1,
  );
}

/** Steps next to each other for the same try and the same garment, or for one more image
 * that the user asked for later. */
function groupSteps(photo: AdminPhotoDetail) {
  const lastTry = Math.max(0, ...photo.steps.map((step) => step.attempt));
  const groups: {
    title: string;
    steps: { step: AdminStep; number: number }[];
    /** The try that was cut off after these steps. */
    interrupted?: number;
  }[] = [];
  photo.steps.forEach((step, index) => {
    const before = photo.steps[index - 1];
    if (
      !before ||
      before.attempt !== step.attempt ||
      before.garment !== step.garment ||
      before.another_image !== step.another_image ||
      // The user asked for several: each one does the same steps again.
      (step.another_image && groups[groups.length - 1].steps.some((s) => s.step.name === step.name))
    ) {
      // The names belong to the garments of the last try.
      const name =
        step.garment !== null && step.attempt === lastTry && photo.garments[step.garment]?.name;
      const about =
        step.garment === null
          ? 'The whole photo'
          : `Garment ${step.garment + 1}${name ? `: ${name}` : ''}`;
      const title = step.another_image
        ? `Another image of ${about[0].toLowerCase()}${about.slice(1)}`
        : lastTry > 1
          ? `Try ${step.attempt}, ${about[0].toLowerCase()}${about.slice(1)}`
          : about;
      groups.push({ title, steps: [] });
    }
    const group = groups[groups.length - 1];
    group.steps.push({ step, number: index + 1 });
    if (
      photo.interrupted.includes(step.attempt) &&
      photo.steps[index + 1]?.attempt !== step.attempt
    )
      group.interrupted = step.attempt;
  });
  return groups;
}

function StepList({
  photo,
  current,
  onSelect,
}: {
  photo: AdminPhotoDetail;
  current: number;
  onSelect: (step: number) => void;
}) {
  const total = photo.seconds || 1;
  const selectedClass = (on: boolean) => (on ? 'bg-stone-100' : 'hover:bg-stone-50');
  return (
    <section aria-label="Every step, in order">
      <h2 className="mb-3.5 text-xl text-stone-800">Every step, in order</h2>
      <div className={`${rowClass} border-b border-stone-200 text-xs text-stone-500`}>
        <span />
        <span className="sm:contents">
          <span>Step</span>
          <span className="hidden sm:block">Model</span>
        </span>
        <span className="hidden sm:block">When</span>
        <span className={numberClass}>Time</span>
        <span className={numberClass}>Cost</span>
      </div>
      <button
        type="button"
        aria-pressed={current === 0}
        onClick={() => onSelect(0)}
        className={`${rowClass} font-medium text-stone-800 transition-colors sm:min-h-11 ${selectedClass(current === 0)}`}
      >
        <span />
        <span className="sm:col-span-2">Input and final result</span>
        <span className="hidden h-1.5 bg-stone-400 sm:block" />
        <span className={numberClass}>
          {photo.seconds === null ? '' : formatSeconds(photo.seconds)}
        </span>
        <span className={numberClass}>
          {photo.cost_usd === null ? '' : formatCost(photo.cost_usd)}
        </span>
      </button>
      {photo.steps.length === 0 && (
        <p className="px-2.5 py-4 text-stone-500">
          {photo.status === 'queued' || photo.status === 'processing'
            ? 'No step has finished yet. Reload the page to check again.'
            : 'No steps were recorded for this photo.'}
        </p>
      )}
      {groupSteps(photo).map(({ title, steps, interrupted }) => (
        <div key={steps[0].number}>
          <h3 className="px-1.5 pb-1.5 pt-5 font-sans text-sm font-medium text-stone-800 sm:px-2.5">
            {title}
          </h3>
          {steps.map(({ step, number }) => (
            <button
              key={number}
              type="button"
              aria-pressed={current === number}
              onClick={() => onSelect(number)}
              className={`${rowClass} transition-colors ${selectedClass(current === number)}`}
            >
              <span className="text-xs tabular-nums text-stone-500">{number}</span>
              <span className="sm:contents">
                <span className={`block min-w-0 ${step.error ? 'text-red-700' : ''}`}>
                  {stepLabel(photo.steps, number - 1)}
                </span>
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-stone-500">
                  <span
                    className="h-2 w-2 shrink-0"
                    style={{ backgroundColor: stepKind(step.name).color }}
                  />
                  <span className="truncate">{modelLabel(step)}</span>
                </span>
              </span>
              {/* The bars show the photo's own time, and another image came later. */}
              <span
                className={`relative hidden h-1.5 overflow-hidden sm:block ${step.another_image ? '' : 'bg-stone-100'}`}
              >
                {!step.another_image && (
                  <span
                    className="absolute inset-y-0 min-w-[3px]"
                    style={{
                      left: `${Math.min(97, (startOf(step, photo.steps) / total) * 100)}%`,
                      width: `${(step.seconds / total) * 100}%`,
                      backgroundColor: step.error ? '#b91c1c' : stepKind(step.name).color,
                    }}
                  />
                )}
              </span>
              <span className={numberClass}>{formatSeconds(step.seconds)}</span>
              <span className={`${numberClass} ${step.error ? 'text-red-700' : ''}`}>
                {stepCost(step)}
              </span>
            </button>
          ))}
          {interrupted && (
            <p className="flex items-center gap-2 px-1.5 py-2 text-red-700 sm:px-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              Try {interrupted} was interrupted here
            </p>
          )}
        </div>
      ))}
    </section>
  );
}

function WholePhoto({
  photo,
  onSelect,
}: {
  photo: AdminPhotoDetail;
  onSelect: (step: number) => void;
}) {
  const failed = photo.steps.findIndex((step) => step.error) + 1;
  return (
    <div className="px-6 pb-6">
      <h2 className="mt-2.5 text-xl text-stone-800">Input and final result</h2>
      {failed > 0 && (
        <Problem text={`Step ${failed} failed: ${stepLabel(photo.steps, failed - 1)}`}>
          <button type="button" onClick={() => onSelect(failed)} className={actionClass}>
            Open the failed step
          </button>
        </Problem>
      )}
      {photo.interrupted.map((number) => {
        const last = lastToEnd(photo.steps, number);
        const where =
          last === -1
            ? 'in its first step'
            : `after step ${last + 1}, ${stepLabel(photo.steps, last)}`;
        return (
          <Problem key={number} text={`Try ${number} was interrupted ${where}`}>
            <p>
              The program was probably stopped in the middle, by an update of the site or a crash.
            </p>
          </Problem>
        );
      })}
      <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div>
          <h3 className={headingClass}>Input: the upload</h3>
          <Picture url={photo.photo_url} caption="The uploaded photo" tall />
        </div>
        <div>
          <h3 className={headingClass}>Output: what the user got</h3>
          {photo.garments.length === 0 && (
            <p className="text-stone-500">
              {photo.error ?? (photo.status === 'ready_for_review' ? 'No garments' : 'Nothing yet')}
            </p>
          )}
          <div className="flex flex-col gap-3.5">
            {photo.garments.map((garment, index) => (
              <Garment key={index} garment={garment} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Garment({ garment }: { garment: AdminGarment }) {
  const category = garment.category && getCategoryLabel(normalizeCategory(garment.category));
  return (
    <div className="flex items-center gap-3.5">
      {garment.image_url ? (
        <EnlargeablePicture
          url={garment.image_url}
          name={garment.name}
          className="h-[108px] w-[81px] shrink-0"
        />
      ) : (
        <span className="flex h-[108px] w-[81px] shrink-0 items-center justify-center border border-dashed border-stone-300 p-1 text-center text-xs text-stone-500">
          No picture
        </span>
      )}
      <div className="min-w-0">
        <p className="text-stone-800">{garment.name}</p>
        <p className="text-xs text-stone-500">
          {[category, garment.type, ...garment.colors].filter(Boolean).join(', ')}
        </p>
        <p
          className={`text-xs ${garment.review_state === 'rejected' ? 'text-red-700' : 'text-stone-800'}`}
        >
          {REVIEW_LABEL[garment.review_state]}
        </p>
        {garment.warnings.map((warning) => (
          <p key={warning} className="text-xs text-red-700">
            {warning}
          </p>
        ))}
      </div>
    </div>
  );
}

function Problem({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="mt-4 flex gap-2.5">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" strokeWidth={1.5} />
      <div className="min-w-0">
        <p className="break-words text-red-700">{text}</p>
        {children}
      </div>
    </div>
  );
}

function StepDetails({ photo, number }: { photo: AdminPhotoDetail; number: number }) {
  const { steps } = photo;
  const step = steps[number - 1];
  const kind = stepKind(step.name);
  const start = startOf(step, steps);
  const startedText = step.another_image
    ? formatMoment(step.started_at)
    : start < 0.1
      ? 'At once'
      : `After ${formatSeconds(start)}`;
  const manyInputs = step.input_urls.length > 1;
  // Nothing at all is left of a step whose content the cleanup deleted.
  const deleted =
    !step.prompt && !step.answer && step.input_urls.length + step.output_urls.length === 0;

  /** The name of a picture, and the step that made it. */
  const inputCaption = (url: string) => {
    const from = steps.findIndex((other) => other.output_urls.includes(url));
    if (from === -1) {
      if (step.another_image) return 'The cut-out';
      // The first step of every try gets the whole photo.
      const [whole] = steps.find((other) => other.attempt === step.attempt)!.input_urls;
      return url === whole ? 'The uploaded photo' : 'The part of the photo that was sent';
    }
    const name =
      steps[from].name === 'tilt_pictures'
        ? tiltedName(steps[from].output_urls.indexOf(url))
        : pictureName(steps[from]);
    return `${name}, from step ${from + 1}`;
  };
  const found = foundNames(step);
  const outputCaption = (index: number) => {
    if (found.length > 0) return `"${found[index]}", in blue`;
    if (step.name === 'tilt_pictures') return tiltedName(index);
    return step.output_urls.length > 1 ? `Garment ${index + 1}` : pictureName(step);
  };

  return (
    <div className="px-6 pb-6">
      <h2 className="mt-2.5 text-xl text-stone-800">{stepLabel(steps, number - 1)}</h2>
      {kind.note && <p className="mt-2 text-stone-600">{kind.note}</p>}
      <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-3">
        {[
          ['Model', modelLabel(step)],
          ['Runs on', kind.runsOn],
          ['Time', formatSeconds(step.seconds)],
          ['Cost', stepCost(step)],
          ['Started', startedText],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-xs text-stone-500">{name}</dt>
            <dd className="mt-0.5 text-stone-800">{value}</dd>
          </div>
        ))}
      </dl>
      {step.error && (
        <Problem text={step.error}>
          <p className="mt-0.5 text-stone-600">
            {step.another_image ? 'The user kept the image from before.' : kind.afterFailure}
          </p>
        </Problem>
      )}
      {deleted ? (
        <p className="mt-5 text-stone-500">
          Nothing more to show. Prompts, answers and pictures are deleted after 30 days.
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="min-w-0">
            <h3 className={headingClass}>{step.model ? 'Input: what we sent' : 'Input'}</h3>
            <div className="flex flex-col gap-3.5">
              {step.input_urls.map((url) => (
                <Picture key={url} url={url} caption={inputCaption(url)} tall={!manyInputs} />
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <h3 className={headingClass}>{step.model ? 'Output: what came back' : 'Output'}</h3>
            <div className="flex flex-col gap-3.5">
              {step.output_urls.map((url, index) => (
                <Picture
                  key={url}
                  url={url}
                  caption={outputCaption(index)}
                  tall={step.output_urls.length === 1}
                />
              ))}
              {step.answer && (
                <pre tabIndex={0} className={`max-h-[340px] ${codeClass}`}>
                  {readableAnswer(step.answer)}
                </pre>
              )}
              {!step.answer && step.output_urls.length === 0 && (
                <p className="text-stone-500">Nothing came back.</p>
              )}
            </div>
          </div>
        </div>
      )}
      {step.prompt && <Prompt text={step.prompt} />}
    </div>
  );
}

/** The cut-out comes first, then the blurred photo when there is one. */
function tiltedName(index: number): string {
  return index === 0 ? 'The tilted cut-out' : 'The tilted photo';
}

function pictureName(step: AdminStep): string {
  if (step.model === 'sam-3') return 'What it found, in blue';
  if (step.name === 'cut_out_garments' || step.name === 'find_garments') return 'The cut-out';
  if (step.name === 'blur_photo') return 'The blurred photo';
  if (step.name === 'make_catalog_image') return 'The catalog image';
  return 'The picture';
}

/** JSON on separate lines, and anything else as it came. */
function readableAnswer(answer: string): string {
  try {
    return JSON.stringify(JSON.parse(answer), null, 2);
  } catch {
    return answer;
  }
}

function Picture({ url, caption, tall }: { url: string; caption: string; tall: boolean }) {
  return (
    <figure>
      <EnlargeablePicture
        url={url}
        name={caption}
        className={`w-full ${tall ? 'h-[280px]' : 'h-[190px]'}`}
      />
      <figcaption className="mt-1.5 text-xs text-stone-500">{caption}</figcaption>
    </figure>
  );
}

function Prompt({ text }: { text: string }) {
  const [whole, setWhole] = useState(false);
  const [long, setLong] = useState(false);
  const textRef = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const element = textRef.current;
    if (element) setLong(element.scrollHeight > element.clientHeight);
  }, [text]);
  return (
    <div className="mt-6">
      <div className="mb-1 flex min-h-8 items-center justify-between gap-3">
        <h3 className="font-sans text-sm font-medium text-stone-800">Exact prompt</h3>
        {long && (
          <button type="button" onClick={() => setWhole(!whole)} className={actionClass}>
            {whole ? 'Show less' : 'Show all of it'}
          </button>
        )}
      </div>
      <pre ref={textRef} tabIndex={0} className={`${codeClass} ${whole ? '' : 'max-h-[190px]'}`}>
        {text}
      </pre>
    </div>
  );
}
