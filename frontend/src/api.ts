import axios from 'axios';
export const AUTH_CHANGED_EVENT = 'secretaria:auth-changed';

const notifyAuthChanged = () => {
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
};

export const api = axios.create({ baseURL: '/api/secretaria' });
api.interceptors.request.use((c) => {
  const t = localStorage.getItem('secretaria_token');
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});
export function setToken(t: string) { localStorage.setItem('secretaria_token', t); localStorage.removeItem(ADMIN_KEY); notifyAuthChanged(); }
export function clearToken() { localStorage.removeItem('secretaria_token'); localStorage.removeItem(ADMIN_KEY); notifyAuthChanged(); }
export function getToken() { return localStorage.getItem('secretaria_token'); }
export function getUserId(): string | null {
  const token = getToken();
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')));
    return decoded.sub || decoded.userId || decoded.id || null;
  } catch {
    return null;
  }
}

// ACCESO INTERNO (impersonación): guarda el token de admin y activa el del usuario destino;
// al volver, restaura el de admin.
const ADMIN_KEY = 'secretaria_admin_token';
export function beginImpersonation(impToken: string) {
  const cur = localStorage.getItem('secretaria_token');
  if (cur) localStorage.setItem(ADMIN_KEY, cur);
  localStorage.setItem('secretaria_token', impToken);
  notifyAuthChanged();
}
export function endImpersonation() {
  const admin = localStorage.getItem(ADMIN_KEY);
  if (admin) localStorage.setItem('secretaria_token', admin);
  localStorage.removeItem(ADMIN_KEY);
  notifyAuthChanged();
}
export function isImpersonating() { return !!localStorage.getItem(ADMIN_KEY); }
