import { decryptSecret, encryptSecret, isEncryptedSecret } from './secret-setting.crypto';

describe('secret setting encryption', () => {
  const previous = process.env.SETTINGS_ENCRYPTION_KEY;

  beforeAll(() => {
    process.env.SETTINGS_ENCRYPTION_KEY = 'test-key-with-at-least-thirty-two-characters';
  });

  afterAll(() => {
    if (previous === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY;
    else process.env.SETTINGS_ENCRYPTION_KEY = previous;
  });

  it('cifra con AES-GCM y recupera el valor original', () => {
    const encrypted = encryptSecret('provider-secret');
    expect(isEncryptedSecret(encrypted)).toBe(true);
    expect(encrypted).not.toContain('provider-secret');
    expect(decryptSecret(encrypted)).toBe('provider-secret');
  });

  it('detecta alteraciones del texto cifrado', () => {
    const encrypted = encryptSecret('provider-secret');
    expect(() => decryptSecret(`${encrypted.slice(0, -2)}AA`)).toThrow();
  });
});
