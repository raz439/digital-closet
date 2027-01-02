// The admin panel's data: what the pipeline did with every user's photos. The
// backend answers only admins.

import { apiRequest } from './api';

export interface AdminGarment {
  name: string;
  category: string | null;
  type: string | null;
  colors: string[];
  warnings: string[];
  image_url: string | null;
  review_state: 'pending' | 'approved' | 'rejected';
}

export interface AdminPhoto {
  id: string;
  owner: string;
  created_at: string;
  status: 'queued' | 'processing' | 'ready_for_review' | 'failed';
  attempts: number;
  error: string | null;
  photo_url: string;
  garments: AdminGarment[];
  failed_steps: string[];
  /** The tries that ended early although no step failed. */
  interrupted: number[];
  /** These three are null when no step was recorded. */
  ai_calls: number | null;
  seconds: number | null;
  cost_usd: number | null;
}

export interface AdminStep {
  /** The user asked for another image, after the photo was done. */
  another_image: boolean;
  attempt: number;
  garment: number | null;
  name: string;
  /** Null when our own code did the work. */
  model: string | null;
  prompt: string | null;
  answer: string | null;
  input_urls: string[];
  output_urls: string[];
  error: string | null;
  started_at: string;
  seconds: number;
  cost_usd: number | null;
}

export interface AdminPhotoDetail extends AdminPhoto {
  steps: AdminStep[];
}

export interface AdminStepTotals {
  name: string;
  model: string | null;
  runs: number;
  failed: number;
  seconds: number;
  slowest: number;
  cost_usd: number;
}

export interface AdminTotals {
  photos: number;
  average_seconds: number;
  steps: AdminStepTotals[];
  days: { day: string; cost_usd: number }[];
}

export interface AdminUser {
  id: string;
  /** The email address, for a user without a name. */
  name: string;
  email: string;
}

/** The users who have uploaded a photo. */
export function fetchAdminUsers(): Promise<AdminUser[]> {
  return apiRequest('/admin/users');
}

/** The photos of one user, or of everyone when the user is ''. */
export function fetchAdminPhotos(user: string): Promise<{ data: AdminPhoto[]; count: number }> {
  return apiRequest(`/admin/photos${ownedBy(user)}`);
}

export function fetchAdminPhoto(id: string): Promise<AdminPhotoDetail> {
  return apiRequest(`/admin/photos/${encodeURIComponent(id)}`);
}

export function fetchAdminTotals(user: string): Promise<AdminTotals> {
  return apiRequest(`/admin/totals${ownedBy(user)}`);
}

function ownedBy(user: string): string {
  return user && `?owner_id=${encodeURIComponent(user)}`;
}

interface StepKind {
  label: string;
  note: string;
  color: string;
  /** What to call the model, when its own name says too little. */
  model?: string;
  runsOn: string;
  paid?: boolean;
  /** What the user got when this step failed. */
  afterFailure: string;
}

const SAM = {
  color: '#4463a8',
  model: 'SAM 3',
  runsOn: 'Roboflow, free credits',
  afterFailure: 'Without garments, the whole photo has to be tried again.',
};
const UNIVERSITY = {
  color: '#0a7b5a',
  runsOn: 'University server',
  afterFailure: 'Without garments, the whole photo has to be tried again.',
};

const STEP_KINDS: Record<string, StepKind> = {
  find_person: {
    ...SAM,
    label: 'Is someone wearing it?',
    note: 'SAM looks for a person first, because worn clothes are handled differently from a single garment.',
  },
  list_garments: {
    ...UNIVERSITY,
    label: 'List the garments',
    note: 'The model lists every garment it can see, with a short name and a box around each. SAM then searches for these names. In a full look, the same answer says if there are sunglasses, and if the top is really a dress.',
  },
  check_accessories: {
    ...UNIVERSITY,
    label: 'Bag or sunglasses?',
    note: 'A separate question, asked when a photo of accessories only has no bag on the list. Older photos were also asked about sunglasses here. SAM searches for one only after a clear yes.',
  },
  check_type: {
    ...UNIVERSITY,
    label: 'Is the top a dress?',
    note: 'Checks that the top is not really the upper half of a dress or a jumpsuit. Since January 2027 the list of garments answers this, so only older photos have this step.',
  },
  find_listed_garments: {
    ...SAM,
    label: 'Find the listed garments',
    note: 'SAM gets the name of every garment on the list in one call, and marks where it sees each one. The scores say how sure it is, from 0 to 1. A name without a score was not found.',
  },
  find_garment: {
    ...SAM,
    label: 'Find a garment',
    note: 'SAM gets one name and a part of the photo, and marks where it sees that garment. A second search for the same name is usually a closer look, for cleaner edges. The scores say how sure it is, from 0 to 1.',
  },
  find_any_garment: {
    ...SAM,
    label: 'Try general names',
    note: 'Nothing was found by name, so SAM gets nine general names in one call, such as skirt and shoes. If the university model did list a garment, this is repeated with the photo turned.',
  },
  cut_out_garments: {
    label: 'Cut out the garments',
    note: 'Our code picks the best marked area for each garment, fixes its edges and removes everything else. An item marked "left_out" got no draft, and the reason is next to it.',
    color: '#a8a29e',
    runsOn: 'Our own code, no AI',
    afterFailure: 'Without garments, the whole photo has to be tried again.',
  },
  // When the garment service did not say which models it called.
  find_garments: {
    label: 'Find and cut out the garments',
    note: 'The garment service did not say which models it called, so all its work is one step. This happens when it does not answer at all.',
    color: '#4463a8',
    model: 'Garment service',
    runsOn: 'Garment service',
    afterFailure: 'Without garments, the whole photo has to be tried again.',
  },
  blur_photo: {
    label: 'Blur the rest of the photo',
    note: 'Our code blurs everything except the garment, so the next model does not get the face.',
    color: '#a8a29e',
    runsOn: 'Our own code, no AI',
    afterFailure: 'The user got the cut-out instead of a catalog image.',
  },
  tilt_pictures: {
    label: 'Tilt the pictures',
    note: 'Our code turns the pictures 15 degrees. The next model often copies a neat item as it is, but a tilted one it has to draw again.',
    color: '#a8a29e',
    runsOn: 'Our own code, no AI',
    afterFailure: 'The user got the cut-out instead of a catalog image.',
  },
  make_catalog_image: {
    label: 'Make the catalog image',
    note: 'The model draws the garment as a clean catalog photo.',
    color: '#b07f1f',
    runsOn: 'OpenRouter',
    paid: true,
    afterFailure: 'The user got the cut-out instead of a catalog image.',
  },
  read_details: {
    ...UNIVERSITY,
    label: 'Read the details',
    note: 'The model reads the type, colors, style, season and name from the picture.',
    afterFailure: 'The user got only the category, and had to fill in the rest.',
  },
};

/** How to show a step. A step this page does not know yet shows its own name. */
export function stepKind(name: string): StepKind {
  return (
    STEP_KINDS[name] ?? {
      label: name.replace(/_/g, ' '),
      note: '',
      color: '#57534e',
      runsOn: 'Unknown',
      afterFailure: '',
    }
  );
}

/** The step's name in the list of a photo, where a search says what it looked for. */
export function stepLabel(steps: AdminStep[], index: number): string {
  const step = steps[index];
  const names = searchedNames(step);
  if (names.length === 0) return stepKind(step.name).label;
  const before = steps
    .slice(0, index)
    .filter((other) => other.attempt === step.attempt)
    .flatMap(searchedNames);
  const what = names.length === 1 ? `"${names[0]}"` : `${names.length} garments`;
  return `Find ${what}${names.every((name) => before.includes(name)) ? ' again' : ''}`;
}

/** The garments that SAM was asked for by name. */
function searchedNames({ name, prompt }: AdminStep): string[] {
  if (name === 'find_listed_garments') return prompt?.split('\n') ?? [];
  return name === 'find_garment' && prompt ? [prompt] : [];
}

/** What each picture of a search for several names shows; empty for any other step. */
export function foundNames({ answer, output_urls }: AdminStep): string[] {
  try {
    const { scores } = JSON.parse(answer ?? '') as { scores?: Record<string, number[]> };
    if (!scores || Array.isArray(scores)) return [];
    const names = Object.keys(scores).filter((name) => scores[name].length > 0);
    // A picture that could not be saved would shift the names.
    return names.length === output_urls.length ? names : [];
  } catch {
    return [];
  }
}

export function modelLabel({ name, model }: { name: string; model: string | null }): string {
  if (model === null) return 'Our code';
  // "bytedance-seed/seedream-5-5" and "muse-glimmer-1.5:latest" without the extras.
  return stepKind(name).model ?? model.replace(/^.*\/|:latest$/g, '');
}

export function formatSeconds(seconds: number): string {
  if (seconds < 59.95) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

export function formatCost(usd: number): string {
  return usd === 0 ? '$0' : `$${usd.toFixed(3)}`;
}

export function stepCost(step: AdminStep): string {
  if (step.cost_usd !== null) return formatCost(step.cost_usd);
  if (step.error) return 'Failed';
  return stepKind(step.name).paid ? 'Unknown' : 'Free';
}

export function formatDay(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatMoment(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${formatDay(date)} at ${time}`;
}

export interface PhotoResult {
  label: string;
  tone: 'good' | 'warning' | 'bad';
}

/** How the photo ended, in a few words. Anything but "good" counts as a problem. */
export function photoResult(photo: AdminPhoto): PhotoResult {
  if (photo.status === 'failed') return { label: 'Failed', tone: 'bad' };
  if (photo.status === 'processing') return { label: 'Being processed', tone: 'good' };
  if (photo.status === 'queued') {
    return photo.attempts > 0
      ? { label: 'Waiting for another try', tone: 'warning' }
      : { label: 'Waiting', tone: 'good' };
  }
  if (photo.failed_steps.includes('make_catalog_image')) {
    return { label: 'Catalog image failed', tone: 'bad' };
  }
  if (photo.failed_steps.includes('read_details')) {
    return { label: 'Reading the details failed', tone: 'bad' };
  }
  if (photo.failed_steps.length > 0) return { label: 'A step failed', tone: 'bad' };
  if (photo.garments.length === 0) return { label: 'No garments found', tone: 'warning' };
  if (photo.attempts > 1) {
    const why = photo.interrupted.map((number) => `, try ${number} was interrupted`).join('');
    return { label: `Worked on try ${photo.attempts}${why}`, tone: 'warning' };
  }
  return { label: 'Worked', tone: 'good' };
}

export const REVIEW_LABEL: Record<AdminGarment['review_state'], string> = {
  pending: 'Waiting for review',
  approved: 'Approved',
  rejected: 'Rejected',
};

export const TONE_CLASS: Record<PhotoResult['tone'], string> = {
  good: 'text-stone-600',
  warning: 'text-amber-700',
  bad: 'text-red-700',
};
