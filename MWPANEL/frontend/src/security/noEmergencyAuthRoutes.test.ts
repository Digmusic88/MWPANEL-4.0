import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('authentication route security', () => {
  it('does not expose hardcoded emergency authentication routes', () => {
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');

    expect(appSource).not.toContain('/family-emergency-login');
    expect(appSource).not.toContain('/emergency-family');
    expect(appSource).not.toContain('/admin-emergency');
  });
});
