export function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message);
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCookieValue('cs_csrf_token');
    if (csrf) headers.set('x-csrf-token', csrf);
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const isPublicAuthRoute =
    typeof window !== 'undefined' &&
    ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/activate-invite'].includes(
      window.location.pathname
    );

  if (res.status === 401 && !path.startsWith('/auth/') && !isPublicAuthRoute) {
    const refreshRes = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      const retryHeaders = new Headers(headers);
      const newCsrf = getCookieValue('cs_csrf_token');
      if (newCsrf) retryHeaders.set('x-csrf-token', newCsrf);
      const retry = await fetch(`/api/v1${path}`, { ...options, headers: retryHeaders, credentials: 'include' });
      if (retry.ok) return retry.json();
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      errBody?.error?.code || 'API_ERROR',
      errBody?.error?.message || `Request failed (${res.status})`
    );
  }

  return res.json();
}
