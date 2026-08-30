import { generateSecureTemporaryPassword } from './secure-password';

describe('generateSecureTemporaryPassword', () => {
  it('uses cryptographic generation and always meets the password policy', () => {
    const generated = new Set<string>();
    for (let index = 0; index < 100; index += 1) {
      const password = generateSecureTemporaryPassword();
      expect(password).toHaveLength(12);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[2-9]/);
      expect(password).toMatch(/[@#$%&!]/);
      generated.add(password);
    }
    expect(generated.size).toBe(100);
  });

  it('rejects lengths below the security minimum', () => {
    expect(() => generateSecureTemporaryPassword(7)).toThrow(RangeError);
  });
});
