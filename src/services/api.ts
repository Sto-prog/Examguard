const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || '/api'
).replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  headers.set('Accept', 'application/json');

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Cannot reach the examination server. Check the network connection and backend address.', 0);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = text; }
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'message' in payload
      ? (payload as { message: string | string[] }).message
      : `Request failed (${response.status}).`;
    throw new ApiError(Array.isArray(message) ? message.join(', ') : String(message), response.status);
  }
  return payload as T;
}

export { API_BASE_URL };


/** Resolve backend-served public files (for example profile images).
 * In local Vite development, /uploads is proxied to NestJS. In deployment,
 * an absolute VITE_API_BASE_URL points this URL at the backend origin.
 */
export function publicAssetUrl(path: string | null | undefined): string | undefined {
  if (!path?.trim()) return undefined;
  try {
    const base = new URL(API_BASE_URL, window.location.origin);
    return new URL(path, base).toString();
  } catch {
    return new URL(path, window.location.origin).toString();
  }
}
