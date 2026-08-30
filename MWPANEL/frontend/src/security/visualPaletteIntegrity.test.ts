import { readFileSync, readdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('paleta visual del panel', () => {
  it('no solicita variantes semánticas moradas en componentes activos', () => {
    const sourceRoot = resolve(process.cwd(), 'src');
    const files = readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' })
      .filter(path => ['.ts', '.tsx'].includes(extname(path)))
      .filter(path => !path.includes('__tests__') && !path.includes('/security/'));

    for (const relativePath of files) {
      const source = readFileSync(resolve(sourceRoot, relativePath), 'utf8');
      expect(source, relativePath).not.toMatch(/(?:tone|color)=['"]purple['"]/);
    }
  });
});
