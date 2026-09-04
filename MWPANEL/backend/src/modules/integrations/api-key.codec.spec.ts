import {
  extractIntegrationApiKey,
  generateIntegrationApiKey,
  hashIntegrationApiKey,
  isIntegrationApiKey,
  parseIntegrationApiKey,
  verifyIntegrationApiKeyHash,
} from './api-key.codec';

describe('integration API-key codec', () => {
  it('generates a versioned high-entropy key and stores only its SHA-256 hash', () => {
    const first = generateIntegrationApiKey();
    const second = generateIntegrationApiKey();

    expect(isIntegrationApiKey(first.raw)).toBe(true);
    expect(first.raw).toMatch(/^mwpk_v1_/);
    expect(first.raw).not.toBe(second.raw);
    expect(first.prefix).toMatch(/^mwpk_v1_[0-9a-f-]{36}_$/i);
    expect(first.raw.startsWith(first.prefix)).toBe(true);
    expect(parseIntegrationApiKey(first.raw)).toEqual({ id: first.id });
    expect(first.hash).toHaveLength(64);
    expect(first.hash).toBe(hashIntegrationApiKey(first.raw));
    expect(verifyIntegrationApiKeyHash(first.raw, first.hash)).toBe(true);
    expect(verifyIntegrationApiKeyHash(second.raw, first.hash)).toBe(false);
    expect(first.hash).not.toContain(first.raw);
  });

  it('rejects malformed credentials', () => {
    expect(isIntegrationApiKey('')).toBe(false);
    expect(isIntegrationApiKey('mwpk_v1_not-a-uuid_short')).toBe(false);
    expect(isIntegrationApiKey('eyJhbGciOiJIUzI1NiJ9.jwt')).toBe(false);
  });

  it('extracts X-API-Key, Bearer and ApiKey headers without accepting query params', () => {
    const generated = generateIntegrationApiKey().raw;

    expect(extractIntegrationApiKey({ 'x-api-key': generated })).toBe(
      generated
    );
    expect(
      extractIntegrationApiKey({ authorization: `Bearer ${generated}` })
    ).toBe(generated);
    expect(
      extractIntegrationApiKey({ authorization: `ApiKey ${generated}` })
    ).toBe(generated);
    expect(
      extractIntegrationApiKey({
        'x-api-key': generated,
        authorization: `Bearer ${generated}`,
      })
    ).toBe(generated);
    expect(
      extractIntegrationApiKey({
        'x-api-key': generated,
        authorization: `Bearer ${generateIntegrationApiKey().raw}`,
      })
    ).toBeNull();
    expect(extractIntegrationApiKey({ authorization: 'Basic abc' })).toBeNull();
    expect(extractIntegrationApiKey({})).toBeNull();
  });
});
