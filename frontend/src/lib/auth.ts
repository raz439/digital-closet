import { createContext, useContext } from 'react';
import type { CurrentUser, Wears } from './api';

export type AuthState =
  | { status: 'checking' }
  | { status: 'signed-out'; error?: string }
  /** `newAccount`: they just signed up, so the app opens the taste quiz. */
  | { status: 'signed-in'; user: CurrentUser; newAccount?: boolean };

export interface AuthContextValue {
  state: AuthState;
  setUser: (user: CurrentUser, newAccount?: boolean) => void;
  logOut: () => void;
  retry: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

/** Which clothes the logged-in user wears; null until they choose. */
export function useWears(): Wears | null {
  const { state } = useAuth();
  return state.status === 'signed-in' ? (state.user.wears ?? null) : null;
}
