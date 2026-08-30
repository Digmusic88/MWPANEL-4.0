import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('HTML enriquecido de apuntes', () => {
  it.each([
    'src/components/student-notes/SharedNoteViewModal.tsx',
    'src/components/student-notes/EditorIntegrado.tsx',
    'src/components/student-notes/PresentationViewer.tsx',
    'src/components/student-notes/PresentationEditor.tsx',
    'src/pages/family/StudentNotesPage.tsx',
  ])('%s sanea cada inserción de HTML', relativePath => {
    const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');
    const htmlAssignments = source.match(/__html:\s*[^}\n]+/g) ?? [];

    expect(htmlAssignments.length).toBeGreaterThan(0);
    expect(htmlAssignments.every(assignment => assignment.includes('DOMPurify.sanitize('))).toBe(true);
  });

  it('la vista previa de tarjeta usa texto, no HTML interpretado', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/components/student-notes/ApunteCard.tsx'),
      'utf8',
    );

    expect(source).not.toMatch(/dangerouslySetInnerHTML/);
  });
});
