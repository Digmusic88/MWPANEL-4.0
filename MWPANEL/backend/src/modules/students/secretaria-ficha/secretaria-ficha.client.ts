import { SECRETARIA_API_URL } from '../../../common/config/secretaria';

export function buildFichaUrl(base: string, mwStudentId: string): string {
  return `${base.replace(/\/+$/, '')}/secretaria/ficha/by-mwpanel/${encodeURIComponent(mwStudentId)}`;
}

export async function getFicha(mwStudentId: string, token: string): Promise<{ status: number; body: any }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(buildFichaUrl(SECRETARIA_API_URL, mwStudentId), {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    });
    let body: any = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}
