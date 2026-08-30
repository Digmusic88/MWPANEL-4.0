const normalizePublicUrl = (value: string | undefined, fallback: string): string =>
  (value?.trim() || fallback).replace(/\/+$/, '');

export const SECRETARIA_PUBLIC_URL = normalizePublicUrl(
  import.meta.env.VITE_SECRETARIA_URL,
  'https://secretaria.mundoworld.school',
);
