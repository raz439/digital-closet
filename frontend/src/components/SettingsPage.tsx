import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import {
  ApiError,
  changePassword,
  deleteAccount,
  updateProfile,
  type CurrentUser,
  type Wears,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { WearsField } from './WearsField';
import {
  loadWeatherLocation,
  saveWeatherLocation,
  searchWeatherLocations,
  type WeatherLocation,
} from '../lib/weather';

const buttonClass =
  'flex items-center justify-center gap-2 border border-stone-200 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-600 transition-colors hover:border-stone-400 hover:text-stone-800 disabled:opacity-40';

interface SettingsPageProps {
  onOpenTasteQuiz: () => void;
  onExport: () => Promise<void>;
  onImport: (file: File) => Promise<void>;
}

export function SettingsPage({ onOpenTasteQuiz, onExport, onImport }: SettingsPageProps) {
  const { state, setUser, logOut } = useAuth();
  if (state.status !== 'signed-in') return null;

  return (
    <div className="max-w-2xl divide-y divide-stone-100 border-t border-stone-100">
      <ProfileSection user={state.user} onSaved={setUser} />
      <Section
        title="Your taste"
        description="A short quiz about the looks you like. Take it, or change your answers."
      >
        <button type="button" onClick={onOpenTasteQuiz} className={buttonClass}>
          Open the taste quiz
        </button>
      </Section>
      <PasswordSection email={state.user.email} />
      <WeatherSection />
      <DataSection onExport={onExport} onImport={onImport} />
      <DeleteAccountSection user={state.user} onDeleted={logOut} />
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-5 py-8 sm:grid-cols-[1fr_1.4fr] sm:gap-10">
      <div>
        <h2 className="text-lg text-stone-800">{title}</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-stone-400">{description}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

interface FieldProps {
  id: string;
  label: string;
  type: 'text' | 'email' | 'password';
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
}

function Field({ id, label, type, autoComplete, value, onChange, hint, error }: FieldProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400"
      >
        {label}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full border-0 border-b border-stone-200 bg-transparent py-1.5 text-[12px] text-stone-700 focus:border-stone-500 focus:outline-none"
      />
      {error ? (
        <p className="mt-1 text-[10px] text-red-700">{error}</p>
      ) : (
        hint && <p className="mt-1 text-[10px] text-stone-400">{hint}</p>
      )}
    </div>
  );
}

/** Runs a form's save and keeps its busy, saved and error state. */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> }>();

  const run = async (save: () => Promise<void>) => {
    setBusy(true);
    setSaved(false);
    setError(undefined);
    try {
      await save();
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? { message: caught.message, fields: caught.fields }
          : { message: 'Something went wrong.', fields: {} },
      );
    } finally {
      setBusy(false);
    }
  };
  const clear = () => {
    setSaved(false);
    setError(undefined);
  };
  return { busy, saved, error, run, clear };
}

function SaveRow({
  label,
  savedText,
  disabled,
  save,
}: {
  label: string;
  savedText: string;
  disabled: boolean;
  save: ReturnType<typeof useSave>;
}) {
  return (
    <div className="flex items-center gap-4">
      <button type="submit" disabled={disabled || save.busy} className={buttonClass}>
        {save.busy && <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />}
        {label}
      </button>
      <p role="status" className={`text-[11px] ${save.error ? 'text-red-700' : 'text-stone-500'}`}>
        {save.error?.message ?? (save.saved ? savedText : '')}
      </p>
    </div>
  );
}

function ProfileSection({
  user,
  onSaved,
}: {
  user: CurrentUser;
  onSaved: (user: CurrentUser) => void;
}) {
  const [fullName, setFullName] = useState(user.full_name ?? '');
  const [email, setEmail] = useState(user.email);
  const [wears, setWears] = useState<Wears | null>(user.wears);
  const save = useSave();
  const newName = fullName.trim();
  const newEmail = email.trim();
  const unchanged =
    newName === (user.full_name ?? '') && newEmail === user.email && wears === user.wears;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save.run(async () => onSaved(await updateProfile(newEmail, newName, wears)));
  };

  return (
    <Section
      title="Profile"
      description="Your name, the email you log in with, and the clothes you wear."
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <Field
          id="settings-name"
          label="Name"
          type="text"
          autoComplete="name"
          value={fullName}
          onChange={(value) => {
            setFullName(value);
            save.clear();
          }}
          error={save.error?.fields.full_name}
        />
        <Field
          id="settings-email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            save.clear();
          }}
          error={save.error?.fields.email}
        />
        <WearsField
          value={wears}
          onChange={(value) => {
            setWears(value);
            save.clear();
          }}
          error={save.error?.fields.wears}
        />
        <SaveRow label="Save" savedText="Saved" disabled={unchanged || !newEmail} save={save} />
      </form>
    </Section>
  );
}

function PasswordSection({ email }: { email: string }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const save = useSave();
  const mismatch = repeat !== '' && next !== repeat;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save.run(async () => {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setRepeat('');
    });
  };
  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    save.clear();
  };

  return (
    <Section title="Password" description="Enter your current password to choose a new one.">
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {/* Tells password managers which account this password belongs to. */}
        <input type="text" autoComplete="username" value={email} readOnly hidden />
        <Field
          id="settings-current-password"
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={edit(setCurrent)}
          error={save.error?.fields.current_password}
        />
        <Field
          id="settings-new-password"
          label="New password"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={edit(setNext)}
          hint="At least 8 characters"
          error={save.error?.fields.new_password}
        />
        <Field
          id="settings-repeat-password"
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          onChange={edit(setRepeat)}
          error={mismatch ? 'The passwords do not match' : undefined}
        />
        <SaveRow
          label="Change password"
          savedText="Password changed"
          disabled={!current || !next || next !== repeat}
          save={save}
        />
      </form>
    </Section>
  );
}

/** The weather city, saved in this browser and shared with the weather card on Looks. */
function WeatherSection() {
  const [location, setLocation] = useState(loadWeatherLocation);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WeatherLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState('');

  const handleSearch = async (event: FormEvent) => {
    event.preventDefault();
    setSearching(true);
    setNote('');
    setResults([]);
    try {
      const found = await searchWeatherLocations(query);
      setResults(found);
      if (found.length === 0) setNote('No matching city found.');
    } catch {
      setNote('City search is unavailable right now.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelect = (city: WeatherLocation) => {
    try {
      saveWeatherLocation(city);
    } catch {
      setNote('Could not save the city in this browser.');
      return;
    }
    setLocation(city);
    setQuery('');
    setResults([]);
    setNote('Saved');
  };

  return (
    <Section
      title="Weather"
      description="The default city for the weather and look recommendations. Saved in this browser."
    >
      <p className="mb-5 text-[12px] text-stone-700">
        {[location.name, location.country].filter(Boolean).join(', ')}
      </p>
      <form onSubmit={handleSearch} className="space-y-5">
        <Field
          id="settings-city"
          label="Change city"
          type="text"
          autoComplete="off"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setNote('');
          }}
        />
        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={searching || query.trim().length < 2}
            className={buttonClass}
          >
            {searching && <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />}
            Search
          </button>
          <p role="status" className="text-[11px] text-stone-500">
            {note}
          </p>
        </div>
      </form>
      {results.length > 0 && (
        <ul className="mt-4 divide-y divide-stone-100 border-y border-stone-100">
          {results.map((city) => (
            <li key={`${city.latitude}-${city.longitude}`}>
              <button
                type="button"
                onClick={() => handleSelect(city)}
                className="w-full px-1 py-2 text-left text-[12px] text-stone-700 transition-colors hover:bg-stone-50"
              >
                {city.name}
                <span className="ml-2 text-[10px] text-stone-400">
                  {[city.admin1, city.country].filter(Boolean).join(', ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function DataSection({ onExport, onImport }: Omit<SettingsPageProps, 'onOpenTasteQuiz'>) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'export' | 'import' | null>(null);

  const run = async (kind: 'export' | 'import', action: () => Promise<void>) => {
    setBusy(kind);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      title="Your data"
      description="Save your pieces to a backup file, or add the pieces from one to your closet."
    >
      <div className="flex gap-3">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void run('export', onExport)}
          className={buttonClass}
        >
          {busy === 'export' && <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />}
          Export
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => importInputRef.current?.click()}
          className={buttonClass}
        >
          {busy === 'import' && <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />}
          Import
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void run('import', () => onImport(file));
            event.target.value = '';
          }}
        />
      </div>
    </Section>
  );
}

function DeleteAccountSection({ user, onDeleted }: { user: CurrentUser; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [typedEmail, setTypedEmail] = useState('');
  const save = useSave();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void save.run(async () => {
      await deleteAccount();
      onDeleted();
    });
  };

  return (
    <Section
      title="Delete account"
      description="Deletes your account with all your pieces, photos, looks and calendar. This cannot be undone."
    >
      {user.is_superuser ? (
        <p className="text-[11px] text-stone-500">An admin account cannot be deleted here.</p>
      ) : !confirming ? (
        <button type="button" onClick={() => setConfirming(true)} className={buttonClass}>
          Delete account
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <Field
            id="settings-delete-email"
            label="Type your email to confirm"
            type="email"
            autoComplete="off"
            value={typedEmail}
            onChange={setTypedEmail}
            hint={user.email}
          />
          <div className="flex items-center gap-4">
            <button
              type="submit"
              disabled={save.busy || typedEmail.trim().toLowerCase() !== user.email.toLowerCase()}
              className="flex items-center gap-2 bg-red-700 px-5 py-2 text-[10px] uppercase tracking-[0.14em] text-white transition-colors hover:bg-red-800 disabled:opacity-40"
            >
              {save.busy && <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />}
              Delete forever
            </button>
            <button
              type="button"
              disabled={save.busy}
              onClick={() => {
                setConfirming(false);
                setTypedEmail('');
                save.clear();
              }}
              className="text-[10px] uppercase tracking-[0.14em] text-stone-400 transition-colors hover:text-stone-700"
            >
              Cancel
            </button>
          </div>
          {save.error && <p className="text-[11px] text-red-700">{save.error.message}</p>}
        </form>
      )}
    </Section>
  );
}
