import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('privacidad de apuntes', () => {
  it.each([
    'src/services/studentNotesApi.ts',
    'src/components/student-notes/SharedNotesView.tsx',
    'src/components/student-notes/SharedNoteViewModal.tsx',
    'src/components/student-notes/VoicePlayer.tsx',
    'src/components/student-notes/ApunteCard.tsx',
    'src/components/student-notes/VoiceNoteModal.tsx',
    'src/components/student-notes/DrawingNoteModal.tsx',
  ])('%s no registra archivos, notas, tokens ni URLs autenticadas', relativePath => {
    const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');
    expect(source).not.toMatch(/console\.(?:log|warn|error)\s*\(/);
    expect(source).not.toMatch(/FINAL FORMDATA|UPLOAD START|Note Data|Token found/i);
    expect(source).not.toMatch(/document\.write\s*\(/);
  });

  it.each([
    'src/components/student-notes/SharedNoteViewModal.tsx',
    'src/components/student-notes/ApunteCard.tsx',
    'src/components/student-notes/DrawingNoteModal.tsx',
  ])('%s cancela la descarga y revoca la URL temporal al desmontarse', relativePath => {
    const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');
    expect(source).toContain('controller.abort()');
    expect(source).toContain('URL.revokeObjectURL(createdBlobUrl)');
    expect(source).toContain('signal: controller.signal');
  });

  it('centraliza las descargas privadas mediante el cliente autenticado', () => {
    const service = readFileSync(resolve(process.cwd(), 'src/services/studentNotesApi.ts'), 'utf8');
    expect(service).toContain('async downloadStream(');
    expect(service).toContain("apiClient.get(`${STUDENT_NOTES_API_BASE}/${id}/stream`");
    expect(service).toContain("responseType: 'blob'");

    for (const relativePath of [
      'src/components/student-notes/VoiceNoteModal.tsx',
      'src/components/student-notes/DrawingNoteModal.tsx',
      'src/components/student-notes/ApunteCard.tsx',
    ]) {
      const source = readFileSync(resolve(process.cwd(), relativePath), 'utf8');
      expect(source).toContain('studentNotesApi.downloadStream(');
    }
  });
});
