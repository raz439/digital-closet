import { useState, type FormEvent } from 'react';
import { Loader2, Shirt } from 'lucide-react';
import { ApiError, logIn, signUp, type Wears } from '../lib/api';
import { useAuth } from '../lib/auth';
import { WearsField } from './WearsField';

type Mode = 'login' | 'signup';

const inputClass =
  'w-full border-0 border-b border-stone-100 bg-transparent py-1.5 text-[11px] text-stone-600 placeholder-stone-300 focus:border-stone-500 focus:outline-none';
const labelClass = 'mb-1 block text-[9px] uppercase tracking-[0.16em] text-stone-400';

function errorText(
  error: unknown,
  mode: Mode,
): { message: string; fields: Record<string, string> } {
  if (!(error instanceof ApiError)) return { message: 'Something went wrong.', fields: {} };
  if (mode === 'login' && error.code === 'bad_request') {
    return { message: 'Wrong email or password.', fields: {} };
  }
  if (error.code === 'validation_error') {
    return { message: 'Please fix the fields below.', fields: error.fields };
  }
  return { message: error.message, fields: {} };
}

export function AuthScreen() {
  const { state, setUser, retry } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [wears, setWears] = useState<Wears | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> }>();

  if (state.status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Loader2 className="h-4 w-4 animate-spin text-stone-400" strokeWidth={1.5} />
      </div>
    );
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setUser(
        mode === 'login'
          ? await logIn(email, password)
          : await signUp(email, password, fullName, wears),
        mode === 'signup',
      );
    } catch (caught) {
      setError(errorText(caught, mode));
      setBusy(false);
    }
  };

  const switchMode = () => {
    setMode(mode === 'login' ? 'signup' : 'login');
    setError(undefined);
  };

  const serverError = state.status === 'signed-out' ? state.error : undefined;

  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-xs space-y-5" noValidate>
        <div className="mb-8 flex flex-col items-center gap-3">
          <Shirt className="h-5 w-5 text-stone-500" strokeWidth={1.5} />
          <h1 className="text-[13px] font-light uppercase tracking-[0.25em] text-stone-600">
            Armoire
          </h1>
          <p className="text-[10px] uppercase tracking-[0.14em] text-stone-400">
            {mode === 'login' ? 'Log in to your closet' : 'Create an account'}
          </p>
        </div>

        {serverError && (
          <div className="flex items-center justify-between gap-3 text-[11px] text-red-700">
            <span>{serverError}</span>
            <button type="button" onClick={retry} className="underline">
              Retry
            </button>
          </div>
        )}

        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className={labelClass}>
              Name
            </label>
            <input
              id="auth-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className={inputClass}
            />
            {error?.fields.full_name && (
              <p className="mt-1 text-[10px] text-red-700">{error.fields.full_name}</p>
            )}
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className={labelClass}>
            Email
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
            autoFocus
          />
          {error?.fields.email && (
            <p className="mt-1 text-[10px] text-red-700">{error.fields.email}</p>
          )}
        </div>

        <div>
          <label htmlFor="auth-password" className={labelClass}>
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
          {mode === 'signup' && !error?.fields.password && (
            <p className="mt-1 text-[10px] text-stone-400">At least 8 characters</p>
          )}
          {error?.fields.password && (
            <p className="mt-1 text-[10px] text-red-700">{error.fields.password}</p>
          )}
        </div>

        {mode === 'signup' && (
          <WearsField value={wears} onChange={setWears} error={error?.fields.wears} />
        )}

        {error && <p className="text-[11px] text-red-700">{error.message}</p>}

        <button
          type="submit"
          disabled={busy || !email || !password || (mode === 'signup' && !wears)}
          className="flex w-full items-center justify-center gap-2 bg-stone-800 py-2.5 text-[10px] uppercase tracking-[0.18em] text-white transition-colors hover:bg-stone-700 disabled:opacity-40"
        >
          {busy && <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />}
          {mode === 'login' ? 'Log in' : 'Sign up'}
        </button>

        <p className="text-center text-[10px] text-stone-400">
          {mode === 'login' ? 'No account yet? ' : 'Already have an account? '}
          <button type="button" onClick={switchMode} className="text-stone-700 underline">
            {mode === 'login' ? 'Sign up' : 'Log in'}
          </button>
        </p>
      </form>
    </div>
  );
}
