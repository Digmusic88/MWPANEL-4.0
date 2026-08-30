import { StudentNotesService } from './student-notes.service';

describe('StudentNotesService PowerPoint export', () => {
  it('genera un contenedor PPTX real y no texto renombrado', async () => {
    const service = new StudentNotesService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const result = await service.generatePowerPoint({
      id: 'note-1',
      title: 'Fracciones equivalentes',
      content: '<p>Una fracción equivalente representa la misma cantidad.</p>',
    } as any);

    expect(Buffer.isBuffer(result)).toBe(true);
    expect(result.length).toBeGreaterThan(5_000);
    expect(result.subarray(0, 2).toString('ascii')).toBe('PK');
  });
});
