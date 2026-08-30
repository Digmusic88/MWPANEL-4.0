/** Valida y normaliza la URL interna del API de Secretaría. */
export function normalizeSecretariaApiUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('SECRETARIA_API_URL no es una URL válida');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('SECRETARIA_API_URL solo admite HTTP o HTTPS');
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/+$/, '');
}

export const SECRETARIA_API_URL = normalizeSecretariaApiUrl(
  process.env.SECRETARIA_API_URL || 'http://mw-secretaria-api:3010/api',
);
