// Calls to the FastAPI backend. Routes and the error shape are described in
// docs/api-contract.md. In development, Vite forwards /api/v1 to port 8000.

const API_BASE = '/api/v1';
const TOKEN_KEY = 'armoire_access_token';

/** Which clothes the user wears. */
export type Wears = 'womens' | 'mens' | 'both';

export interface CurrentUser {
  id: string;
  email: string;
  full_name: string | null;
  wears: Wears | null;
  is_superuser: boolean;
}

/** An error answer from the backend, or a failure to reach it (status 0). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The server could not be reached or failed, so the request itself may be fine. */
  get serverDown(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function storeToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

interface RequestOptions {
  method?: string;
  json?: unknown;
  form?: Record<string, string>;
  file?: Blob;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  } else if (options.form) {
    body = new URLSearchParams(options.form);
  } else if (options.file) {
    body = new FormData();
    body.append('file', options.file);
  }
  const token = getStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? (body ? 'POST' : 'GET'),
      headers,
      body,
    });
  } catch {
    throw new ApiError(
      0,
      'network_error',
      'Could not reach the server. Check your connection and try again.',
    );
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as { error?: Partial<ApiError> } | null)?.error;
    // A proxy (Vite or Caddy) answers 5xx itself when the backend is down.
    if (response.status >= 500 && !error) {
      throw new ApiError(
        response.status,
        'server_unavailable',
        'The server is not available right now. Please try again in a moment.',
      );
    }
    throw new ApiError(
      response.status,
      error?.code ?? 'error',
      error?.message ?? `The server answered ${response.status}.`,
      error?.fields ?? {},
    );
  }
  return data as T;
}

export async function logIn(email: string, password: string): Promise<CurrentUser> {
  const { access_token } = await apiRequest<{ access_token: string }>('/login/access-token', {
    form: { username: email, password },
  });
  storeToken(access_token);
  return getCurrentUser();
}

export async function signUp(
  email: string,
  password: string,
  fullName: string,
  wears: Wears | null,
): Promise<CurrentUser> {
  await apiRequest('/users/signup', {
    json: { email, password, full_name: fullName || null, wears },
  });
  return logIn(email, password);
}

export function getCurrentUser(): Promise<CurrentUser> {
  return apiRequest<CurrentUser>('/users/me');
}

export function updateProfile(
  email: string,
  fullName: string,
  wears: Wears | null,
): Promise<CurrentUser> {
  return apiRequest<CurrentUser>('/users/me', {
    method: 'PATCH',
    // The server refuses an empty choice, so a user who has not chosen yet sends none.
    json: { email, full_name: fullName || null, ...(wears && { wears }) },
  });
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiRequest('/users/me/password', {
    method: 'PATCH',
    json: { current_password: currentPassword, new_password: newPassword },
  });
}

export async function deleteAccount(): Promise<void> {
  await apiRequest('/users/me', { method: 'DELETE' });
}
