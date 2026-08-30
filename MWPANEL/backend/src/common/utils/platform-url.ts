const FALLBACK_PLATFORM_URL = 'https://plataforma.mundoworld.school';

/** URL pública canónica, sin barra final, para enlaces en emails y avisos. */
export const PUBLIC_PLATFORM_URL = (
  process.env.PLATFORM_URL || FALLBACK_PLATFORM_URL
).replace(/\/+$/, '');

export function publicPlatformUrl(path = ''): string {
  if (!path) return PUBLIC_PLATFORM_URL;
  return `${PUBLIC_PLATFORM_URL}/${path.replace(/^\/+/, '')}`;
}
