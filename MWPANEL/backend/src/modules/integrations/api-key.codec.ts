import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto';

export const INTEGRATION_API_KEY_SCHEME = 'mwpk_v1';
export const INTEGRATION_API_KEY_PATTERN =
  /^mwpk_v1_([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})_([A-Za-z0-9_-]{43})$/i;

export interface GeneratedIntegrationApiKey {
  id: string;
  raw: string;
  prefix: string;
  hash: string;
}

export interface ParsedIntegrationApiKey {
  id: string;
}

export function hashIntegrationApiKey(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function isIntegrationApiKey(raw: string): boolean {
  return parseIntegrationApiKey(raw) !== null;
}

export function parseIntegrationApiKey(
  raw: string
): ParsedIntegrationApiKey | null {
  const match = raw.match(INTEGRATION_API_KEY_PATTERN);
  if (!match) return null;
  return { id: match[1].toLowerCase() };
}

export function verifyIntegrationApiKeyHash(
  raw: string,
  expectedHash: string
): boolean {
  if (!/^[0-9a-f]{64}$/i.test(expectedHash || '')) return false;
  const actual = Buffer.from(hashIntegrationApiKey(raw), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function generateIntegrationApiKey(): GeneratedIntegrationApiKey {
  const publicId = randomUUID();
  const secret = randomBytes(32).toString('base64url');
  const prefix = `${INTEGRATION_API_KEY_SCHEME}_${publicId}_`;
  const raw = `${prefix}${secret}`;

  return {
    id: publicId,
    raw,
    prefix,
    hash: hashIntegrationApiKey(raw),
  };
}

export function extractIntegrationApiKey(
  headers: Record<string, unknown>
): string | null {
  const xApiKey = headers['x-api-key'];
  const headerKey =
    typeof xApiKey === 'string'
      ? xApiKey.trim() || null
      : Array.isArray(xApiKey) && typeof xApiKey[0] === 'string'
      ? xApiKey[0].trim() || null
      : null;

  const authorization = headers.authorization;
  const authorizationMatch =
    typeof authorization === 'string'
      ? authorization.match(/^(?:Bearer|ApiKey)\s+(.+)$/i)
      : null;
  const authorizationKey = authorizationMatch?.[1]?.trim() || null;

  if (headerKey && authorizationKey && headerKey !== authorizationKey)
    return null;
  return headerKey || authorizationKey;
}
