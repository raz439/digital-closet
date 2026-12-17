import { createContext, useContext } from 'react';
import type { CurrentUser } from './api';

export type AuthState =
  | { status: 'checking' }
  | { status: 'signed-out'; error?: string }
  | { status: 'signed-in'; user: CurrentUser };

export interface AuthContextValue {
  state: AuthState;
  setUser: (user: CurrentUser) => void;
  logOut: () => void;
  retry: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
