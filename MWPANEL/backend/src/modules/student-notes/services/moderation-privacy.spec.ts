import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('student notes moderation privacy', () => {
  it.each([
    'src/modules/student-notes/services/azure-content-safety.service.ts',
    'src/modules/student-notes/services/moderation.service.ts',
  ])('%s does not log note content or moderation phrase lists', relativePath => {
    const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');

    expect(source).not.toMatch(/logger\.debug\([^\n]*(?:substring\(|imageUrl|suspiciousPhrases|JSON\.stringify\(dto)/);
  });
});
