import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  fetchAdminPhoto,
  fetchAdminPhotos,
  fetchAdminTotals,
  formatCost,
  formatDay,
  formatMoment,
  formatSeconds,
  modelLabel,
  photoResult,
  REVIEW_LABEL,
  stepKind,
  TONE_CLASS,
  type AdminGarment,
  type AdminPhoto,
  type AdminTotals,
} from '../lib/adminApi';
import { ApiError } from '../lib/api';
import { AdminPhotoSteps } from './AdminPhotoSteps';

/**
 * The admin panel. Its address says what it shows, so a page can be shared and
 * the Back button works: #admin, #admin/problems, #admin/rejected, #admin/totals
 * and #admin/photo/<id>/<step number>.
 */
export function AdminPage({ path }: { path: string }) {
  const [, page, photoId, step] = path.split('/');
  if (page === 'photo' && photoId) {
    return <PhotoPage key={photoId} id={photoId} step={Number(step) || 0} />;
  }
  return (
    <>
      <h1 className="mb-5 text-2xl font-light tracking-wide text-stone-800">Admin</h1>
      <nav aria-label="Admin pages" className="mb-6 flex border-b border-stone-100">
        <Tab href="#admin" active={page !== 'totals'}>
          Photos
        </Tab>
        <Tab href="#admin/totals" active={page === 'totals'}>
          Totals
        </Tab>
      </nav>
      {page === 'totals' ? <TotalsPage /> : <PhotosPage filter={page} />}
    </>
  );
}

function Tab({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`-mb-px border-b-2 px-4 py-3 text-[10px] uppercase tracking-[0.16em] transition-colors ${
        active
          ? 'border-stone-700 text-stone-700'
          : 'border-transparent text-stone-500 hover:text-stone-700'
      }`}
    >
      {children}
    </a>
  );
}

/** Loads the data once when the page opens, and shows loading and errors. */
function Loaded<T>({
  load,
  children,
}: {
  load: () => Promise<T>;
  children: (data: T) => ReactNode;
}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    load().then(
      (loaded) => active && setData(loaded),
      (caught: unknown) =>
        active && setError(caught instanceof ApiError ? caught.message : 'Something went wrong.'),
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  if (error) {
    return (
      <div role="alert" className="text-sm">
        <p className="text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setAttempt((current) => current + 1);
          }}
          className="mt-2 text-stone-600 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-stone-800"
        >
          Try again
        </button>
      </div>
    );
  }
  if (data === null) return <p className="text-sm text-stone-500">Loading...</p>;
  return children(data);
}

function PhotoPage({ id, step }: { id: string; step: number }) {
  const load = useCallback(() => fetchAdminPhoto(id), [id]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <>
      <a
        href="#admin"
        className="mb-3 inline-flex min-h-8 items-center text-sm text-stone-600 underline decoration-stone-300 underline-offset-4 transition-colors hover:text-stone-800"
      >
        Back to all photos
      </a>
      <Loaded load={load}>{(photo) => <AdminPhotoSteps photo={photo} selected={step} />}</Loaded>
    </>
  );
}

function PhotosPage({ filter }: { filter?: string }) {
  return (
    <Loaded load={fetchAdminPhotos}>
      {({ data, count }) => {
        const problems = data.filter((photo) => photoResult(photo).tone !== 'good');
        const rejected = data.filter((photo) =>
          photo.garments.some((garment) => garment.review_state === 'rejected'),
        );
        const [shown, empty] =
          filter === 'problems'
            ? [problems, 'No photo had a problem.']
            : filter === 'rejected'
              ? [rejected, 'Nobody has rejected a garment.']
              : [data, 'Nobody has uploaded a photo yet.'];
        return (
          <>
            <div className="mb-7 flex gap-1.5">
              <Filter href="#admin" active={shown === data}>
                All {data.length}
              </Filter>
              <Filter href="#admin/problems" active={shown === problems}>
                Had a problem {problems.length}
              </Filter>
              <Filter href="#admin/rejected" active={shown === rejected}>
                Rejected {rejected.length}
              </Filter>
            </div>
            {shown.length === 0 ? (
              <p className="text-sm text-stone-500">{empty}</p>
            ) : (
              <PhotosTable photos={shown} />
            )}
            {count > data.length && (
              <p className="mt-6 text-xs text-stone-500">
                These are the newest {data.length} of {count} photos.
              </p>
            )}
          </>
        );
      }}
    </Loaded>
  );
}

function Filter({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={active ? 'true' : undefined}
      className={`px-3 py-1.5 text-[10px] uppercase tracking-[0.14em] transition-colors touch:py-2.5 ${
        active ? 'bg-stone-800 text-white' : 'text-stone-500 hover:bg-stone-50 hover:text-stone-700'
      }`}
    >
      {children}
    </a>
  );
}

const headClass = 'pb-2.5 pl-0 pr-4 text-xs font-normal text-stone-500';
const cellClass = 'border-t border-stone-100 py-3.5 pl-0 pr-4 font-normal';
const numberClass = 'whitespace-nowrap text-right tabular-nums last:pr-0';

function PhotosTable({ photos }: { photos: AdminPhoto[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] text-left text-sm text-stone-700">
        <thead>
          <tr>
            <th className={`w-[22%] ${headClass}`}>Photo</th>
            <th className={`w-[20%] ${headClass}`}>What the user got</th>
            <th className={`w-[15%] ${headClass}`}>User's decision</th>
            <th className={`w-[19%] ${headClass}`}>Result</th>
            <th className={`w-[7%] ${headClass} ${numberClass}`}>AI calls</th>
            <th className={`w-[10%] ${headClass} ${numberClass}`}>Time</th>
            <th className={`w-[7%] ${headClass} ${numberClass}`}>Cost</th>
          </tr>
        </thead>
        <tbody>
          {photos.map((photo) => {
            const { label, tone } = photoResult(photo);
            return (
              <tr key={photo.id} className="relative transition-colors hover:bg-stone-50">
                <th scope="row" className={cellClass}>
                  <div className="flex items-center gap-4">
                    <img
                      src={photo.photo_url}
                      alt=""
                      loading="lazy"
                      className="h-20 w-[60px] shrink-0 bg-stone-50 object-cover"
                    />
                    <div className="min-w-0">
                      {/* The link covers the whole row. */}
                      <a
                        href={`#admin/photo/${photo.id}`}
                        className="text-stone-800 after:absolute after:inset-0"
                      >
                        {formatMoment(photo.created_at)}
                      </a>
                      <p className="text-xs text-stone-500">{photo.owner}</p>
                    </div>
                  </div>
                </th>
                <td className={cellClass}>
                  <div className="flex flex-wrap gap-1.5">
                    {photo.garments.map((garment, index) => (
                      <GarmentPicture key={index} garment={garment} />
                    ))}
                  </div>
                </td>
                <td className={cellClass}>
                  <Decisions photo={photo} />
                </td>
                <td className={`${cellClass} ${TONE_CLASS[tone]}`}>{label}</td>
                {photo.seconds === null ? (
                  <td colSpan={3} className={`${cellClass} ${numberClass} text-stone-500`}>
                    {photo.status === 'queued' || photo.status === 'processing'
                      ? ''
                      : 'Not recorded'}
                  </td>
                ) : (
                  <>
                    <td className={`${cellClass} ${numberClass}`}>{photo.ai_calls}</td>
                    <td className={`${cellClass} ${numberClass}`}>
                      {formatSeconds(photo.seconds)}
                    </td>
                    <td className={`${cellClass} ${numberClass}`}>
                      {formatCost(photo.cost_usd ?? 0)}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** What the user decided; with several garments, how many of them for each decision. */
function Decisions({ photo: { garments, status } }: { photo: AdminPhoto }) {
  if (garments.length === 0) {
    const done = status === 'failed' || status === 'ready_for_review';
    return done && <p className="text-stone-500">Nothing to review</p>;
  }
  return (['approved', 'rejected', 'pending'] as const).map((state) => {
    const count = garments.filter((garment) => garment.review_state === state).length;
    if (count === 0) return null;
    const label = REVIEW_LABEL[state];
    return (
      <p key={state} className={state === 'rejected' ? 'text-red-700' : ''}>
        {garments.length === 1 ? label : `${count} ${label.toLowerCase()}`}
      </p>
    );
  });
}

function GarmentPicture({ garment }: { garment: AdminGarment }) {
  if (garment.image_url) {
    return (
      <img
        src={garment.image_url}
        alt={garment.name}
        title={garment.name}
        loading="lazy"
        className="h-[60px] w-[45px] bg-stone-50 object-contain"
      />
    );
  }
  return (
    <span
      title={garment.name}
      className="flex h-[60px] w-[45px] items-center justify-center overflow-hidden border border-dashed border-stone-300 text-center text-xs text-stone-500"
    >
      {garment.name.split(' ').pop()}
    </span>
  );
}

const DAYS_SHOWN = 14;

function TotalsPage() {
  return (
    <Loaded load={fetchAdminTotals}>
      {(totals) =>
        totals.photos === 0 ? (
          <p className="text-sm text-stone-500">Nothing is recorded yet.</p>
        ) : (
          <Totals totals={totals} />
        )
      }
    </Loaded>
  );
}

function Totals({ totals }: { totals: AdminTotals }) {
  const calls = totals.steps.filter((step) => step.model !== null);
  const runs = calls.reduce((sum, step) => sum + step.runs, 0);
  const failed = calls.reduce((sum, step) => sum + step.failed, 0);
  const cost = totals.steps.reduce((sum, step) => sum + step.cost_usd, 0);
  const days = totals.days.slice(-DAYS_SHOWN);
  // One line for each kind of step, also when its model changed over time.
  const secondsByStep = new Map<string, number>();
  for (const step of totals.steps) {
    secondsByStep.set(step.name, (secondsByStep.get(step.name) ?? 0) + step.seconds);
  }
  const range = [totals.days[0], totals.days[totals.days.length - 1]].map(({ day }) =>
    dayName(day),
  );

  return (
    <div className="text-sm text-stone-700">
      <p className="mb-5 text-xs text-stone-500">
        {range[0] === range[1]
          ? `All photos from ${range[0]}.`
          : `All photos from ${range[0]} to ${range[1]}.`}
      </p>
      <dl className="grid gap-x-8 gap-y-6 pb-11 sm:grid-cols-3">
        <Stat label="Total cost" value={formatCost(cost)}>
          {formatCost(cost / totals.photos)} for each photo
        </Stat>
        <Stat label="Average time" value={formatSeconds(totals.average_seconds)}>
          {totals.photos} photo{totals.photos === 1 ? '' : 's'}
        </Stat>
        <Stat label="Failed AI calls" value={String(failed)}>
          of {runs} calls
        </Stat>
      </dl>

      <div className="mb-11 grid gap-x-16 gap-y-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-3.5 text-xl text-stone-800">
            Cost by day{totals.days.length > DAYS_SHOWN && `, last ${DAYS_SHOWN} days with photos`}
          </h2>
          {days.map(({ day, cost_usd }) => (
            <div
              key={day}
              className="grid min-h-8 grid-cols-[56px_minmax(0,1fr)_56px] items-center gap-3"
            >
              <span>{dayName(day)}</span>
              <Bar share={cost_usd / Math.max(...days.map((other) => other.cost_usd))} />
              <span className="text-right tabular-nums">{formatCost(cost_usd)}</span>
            </div>
          ))}
        </section>
        <section>
          <h2 className="mb-3.5 text-xl text-stone-800">
            Where the time goes, for an average photo
          </h2>
          {[...secondsByStep].map(([name, seconds]) => (
            <div key={name} className="mb-4">
              <div className="mb-1.5 flex justify-between gap-3">
                <span>{stepKind(name).label}</span>
                <span className="tabular-nums">{formatSeconds(seconds / totals.photos)}</span>
              </div>
              <Bar share={seconds / Math.max(...secondsByStep.values())} />
            </div>
          ))}
        </section>
      </div>

      <h2 className="mb-4 text-xl text-stone-800">By model</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr>
              <th className={`w-[40%] ${headClass}`}>Model</th>
              <th className={`${headClass} ${numberClass}`}>Calls</th>
              <th className={`${headClass} ${numberClass}`}>Failed</th>
              <th className={`${headClass} ${numberClass}`}>Average time</th>
              <th className={`${headClass} ${numberClass}`}>Slowest</th>
              <th className={`${headClass} ${numberClass}`}>Cost</th>
            </tr>
          </thead>
          <tbody>
            {calls.map((step) => (
              <tr key={`${step.name} ${step.model}`}>
                <th scope="row" className={cellClass}>
                  <p className="text-stone-800">{modelLabel(step)}</p>
                  <p className="text-xs text-stone-500">{stepKind(step.name).label}</p>
                </th>
                <td className={`${cellClass} ${numberClass}`}>{step.runs}</td>
                <td
                  className={`${cellClass} ${numberClass} ${step.failed > 0 ? 'text-red-700' : ''}`}
                >
                  {step.failed}
                </td>
                <td className={`${cellClass} ${numberClass}`}>
                  {formatSeconds(step.seconds / step.runs)}
                </td>
                <td className={`${cellClass} ${numberClass}`}>{formatSeconds(step.slowest)}</td>
                <td className={`${cellClass} ${numberClass}`}>
                  {stepKind(step.name).paid ? formatCost(step.cost_usd) : 'Free'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** "2026-12-28" as "Dec 28". Noon, so no time zone moves it to another day. */
function dayName(day: string): string {
  return formatDay(new Date(`${day}T12:00:00`));
}

function Stat({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="mt-0.5 text-xl font-light tabular-nums text-stone-800">{value}</dd>
      <dd className="text-xs text-stone-500">{children}</dd>
    </div>
  );
}

function Bar({ share }: { share: number }) {
  return (
    <span
      className="block h-2.5 rounded-r-[3px] bg-stone-600"
      style={{ width: `${(share || 0) * 100}%` }}
    />
  );
}
