import { BACKGROUND_HEADER, ErrorCode, ErrorResponseSchema } from '@orions-frontier/shared';

export const API_URL = `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/api`;

type Query = Record<string, string | number | boolean | null | undefined>;

// The auth store's token; read from memory so another tab's login does not switch this tab's account.
let authToken: string | null = null;
export const setAuthToken = (token: string | null) => {
  authToken = token;
};

// Replaced by the auth store on load; until then a 401 has no session to end.
let sessionExpired: () => void = () => undefined;
/** The auth store ends the session when the server rejects the token (HTTP 401, WS 4401). */
export const onSessionExpired = (handler: () => void) => {
  sessionExpired = handler;
};
export const expireSession = () => {
  sessionExpired();
};

export class ApiError extends Error {
  /** Null when the answer did not come from the API, e.g. from the proxy. */
  readonly code: ErrorCode | null;

  constructor(
    public readonly status: number,
    public readonly data: unknown,
    statusText: string
  ) {
    const body = ErrorResponseSchema.safeParse(data);
    super((body.success && body.data.error.message) || statusText);
    this.code = body.success ? body.data.error.code : null;
    this.name = 'ApiError';
  }
}

export const apiErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

/** False while the tab is in the background; there is no page in tests and in the prerender. */
const inBackground = () => typeof document !== 'undefined' && document.hidden;

async function request<T>(method: string, path: string, body?: object, params?: Query): Promise<T> {
  const url = new URL(API_URL + path);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
  }

  const token = authToken;
  const response = await fetch(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(inBackground() ? { [BACKGROUND_HEADER]: '1' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new ApiError(response.status, data, response.statusText);
    // A wrong password is a 401 as well, but the session it was typed in stays valid.
    if (response.status === 401 && error.code !== ErrorCode.INVALID_CREDENTIALS) expireSession();
    throw error;
  }

  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- T is the shared type from the response schema of the route; the server encodes every response with it.
  return data as T;
}

export const apiClient = {
  get: <T>(path: string, config?: { params?: Query }) =>
    request<T>('GET', path, undefined, config?.params),
  post: <T = void>(path: string, body?: object) => request<T>('POST', path, body),
  patch: <T = void>(path: string, body?: object) => request<T>('PATCH', path, body),
  put: <T = void>(path: string, body?: object) => request<T>('PUT', path, body),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
};
