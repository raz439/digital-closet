import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, getCurrentUser, getStoredToken, storeToken } from '../lib/api';
import { AuthContext, type AuthContextValue, type AuthState } from '../lib/auth';
import { AuthScreen } from './AuthScreen';

/** Shows the login screen until the user is signed in, then the app. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() =>
    getStoredToken() ? { status: 'checking' } : { status: 'signed-out' },
  );

  const check = useCallback(async () => {
    if (!getStoredToken()) {
      setState({ status: 'signed-out' });
      return;
    }
    setState({ status: 'checking' });
    try {
      setState({ status: 'signed-in', user: await getCurrentUser() });
    } catch (error) {
      const serverDown = error instanceof ApiError && error.serverDown;
      // Keep the token when the server is only down; drop it when the server
      // says it is no longer valid.
      if (!serverDown) storeToken(null);
      setState({
        status: 'signed-out',
        error: serverDown ? (error as ApiError).message : undefined,
      });
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  const value: AuthContextValue = {
    state,
    setUser: (user, newAccount) => setState({ status: 'signed-in', user, newAccount }),
    logOut: () => {
      storeToken(null);
      setState({ status: 'signed-out' });
    },
    retry: () => void check(),
  };
  return (
    <AuthContext.Provider value={value}>
      {state.status === 'signed-in' ? children : <AuthScreen />}
    </AuthContext.Provider>
  );
}
