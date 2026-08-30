const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

/** Base usada por todos los clientes HTTP. En producción se recomienda `/api`. */
export const API_BASE_URL = (configuredApiUrl || '/api').replace(/\/$/, '');

/** Origen del backend para recursos que viven fuera de `/api` (por ejemplo uploads). */
export const API_ORIGIN = (() => {
  if (API_BASE_URL.startsWith('http://') || API_BASE_URL.startsWith('https://')) {
    try {
      const url = new URL(API_BASE_URL);
      const pathname = url.pathname.replace(/\/api\/?$/, '');
      return `${url.origin}${pathname}`.replace(/\/$/, '');
    } catch {
      return window.location.origin;
    }
  }

  return window.location.origin;
})();

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export function backendAssetUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_ORIGIN}${normalizedPath}`;
}
