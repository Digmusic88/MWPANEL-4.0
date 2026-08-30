import axios from 'axios';
import { message } from 'antd';
export const api = axios.create({ baseURL: '/api/secretaria' });
export const AUTH_CHANGED_EVENT = 'secretaria-auth-changed';

function notifyAuthChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
  }
}

api.interceptors.request.use((c) => {
  const t = sessionStorage.getItem('secretaria_token');
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});
export function setToken(t: string) {
  sessionStorage.setItem('secretaria_token', t);
  sessionStorage.removeItem(ADMIN_KEY);
  notifyAuthChanged();
}
export function clearToken() {
  sessionStorage.removeItem('secretaria_token');
  sessionStorage.removeItem(ADMIN_KEY);
  notifyAuthChanged();
}
export function getToken() { return sessionStorage.getItem('secretaria_token'); }
export function getUserId(): string | null {
  const t = getToken();
  if (!t) return null;
  try { const p = JSON.parse(atob(t.split('.')[1])); return p.sub || p.id || null; } catch { return null; }
}

// ACCESO INTERNO (impersonación): guarda el token de admin y activa el del usuario destino;
// al volver, restaura el de admin.
const ADMIN_KEY = 'secretaria_admin_token';
export function beginImpersonation(impToken: string) {
  const cur = sessionStorage.getItem('secretaria_token');
  if (cur) sessionStorage.setItem(ADMIN_KEY, cur);
  sessionStorage.setItem('secretaria_token', impToken);
  notifyAuthChanged();
}
export function endImpersonation() {
  const admin = sessionStorage.getItem(ADMIN_KEY);
  if (admin) sessionStorage.setItem('secretaria_token', admin);
  sessionStorage.removeItem(ADMIN_KEY);
  notifyAuthChanged();
}
export function isImpersonating() { return !!sessionStorage.getItem(ADMIN_KEY); }

api.interceptors.response.use(
  (r) => r,
  (error) => {
    if (error?.response?.status === 409 && error.response.data?.code === 'VERSION_CONFLICT') {
      message.warning('Otro usuario cambió este registro mientras lo editabas. Recarga para ver la versión actual antes de guardar.');
    }
    return Promise.reject(error);
  },
);
