export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4000';

export class ApiClientError extends Error {
  statusCode: number;
  errorCode: string;
  details?: any;
  correlationId?: string;

  constructor(payload: {
    statusCode: number;
    errorCode?: string;
    message?: string;
    details?: any;
    correlationId?: string;
  }) {
    super(payload.message || 'Request failed');
    this.name = 'ApiClientError';
    this.statusCode = payload.statusCode;
    this.errorCode = payload.errorCode || 'REQUEST_ERROR';
    this.details = payload.details;
    this.correlationId = payload.correlationId;
  }
}

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<{ accessToken: string; user: any } | null> | null = null;

const SESSION_HINT_KEY = 'caregrid_session_active';

export function hasSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSessionHint(active: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage restriction
  }
}

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function generateIdempotencyKey(prefix = 'cg'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export async function restoreSessionWithRefresh(): Promise<{
  accessToken: string;
  user: any;
} | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        });
        if (!res.ok) {
          inMemoryAccessToken = null;
          setSessionHint(false);
          return null;
        }
        const data = await res.json();
        inMemoryAccessToken = data.accessToken || null;
        if (inMemoryAccessToken) {
          setSessionHint(true);
          return { accessToken: inMemoryAccessToken, user: data.user };
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const restored = await restoreSessionWithRefresh();
  return restored?.accessToken || null;
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
    skipAuthRefresh?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAccessToken) {
    headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const exec = () =>
    fetch(`${API_BASE_URL}${path}`, {
      method: options.method || 'GET',
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

  let res = await exec();

  // Attempt one silent refresh if access token expired
  if (res.status === 401 && !options.skipAuthRefresh && !path.startsWith('/auth/')) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      headers['Authorization'] = `Bearer ${refreshed}`;
      res = await exec();
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    if (typeof payload === 'object' && payload !== null) {
      const obj = payload as any;
      const detailedMsg =
        Array.isArray(obj.details) && obj.details.length > 0
          ? obj.details.map((d: unknown) => String(d)).join(' ')
          : obj.message;
      throw new ApiClientError({
        statusCode: res.status,
        errorCode: obj.errorCode,
        message: detailedMsg || obj.message,
        details: obj.details,
        correlationId: obj.correlationId,
      });
    }
    throw new ApiClientError({
      statusCode: res.status,
      message: typeof payload === 'string' && payload ? payload : res.statusText,
    });
  }

  return payload as T;
}

export async function downloadProtectedPdf(path: string, filename: string) {
  const headers: Record<string, string> = {};
  if (inMemoryAccessToken) {
    headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }
  let res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers,
    credentials: 'include',
  });

  if (res.status === 401) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      headers['Authorization'] = `Bearer ${refreshed}`;
      res = await fetch(`${API_BASE_URL}${path}`, {
        method: 'GET',
        headers,
        credentials: 'include',
      });
    }
  }

  if (!res.ok) {
    let msg = 'Unable to download PDF report.';
    try {
      const err = await res.json();
      msg = err.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
