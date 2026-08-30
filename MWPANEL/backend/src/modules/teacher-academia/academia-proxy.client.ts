import { SECRETARIA_API_URL } from '../../common/config/secretaria';

export function buildUrl(base: string, path: string, query: Record<string, string | undefined>): string {
  if (/^[a-z][a-z\d+.-]*:/i.test(path) || path.includes('..') || /[?#]/.test(path)) {
    throw new Error('Ruta de Secretaría no permitida');
  }
  const normalizedBase = base.replace(/\/+$/, '');
  const normalizedPath = path.replace(/^\/+/, '');
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${normalizedBase}/${normalizedPath}${qs ? `?${qs}` : ''}`;
}

export interface ForwardOpts {
  query?: Record<string, string | undefined>;
  body?: any;
}

/** Reenvía una petición al backend de Secretaría con el JWT (crudo) del profesor. */
export async function forwardToSecretaria(
  method: 'GET' | 'POST' | 'DELETE' | 'PATCH',
  path: string,
  token: string,
  opts: ForwardOpts = {},
): Promise<{ status: number; body: any }> {
  const url = buildUrl(SECRETARIA_API_URL, path, opts.query || {});
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
    let body: any = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}
