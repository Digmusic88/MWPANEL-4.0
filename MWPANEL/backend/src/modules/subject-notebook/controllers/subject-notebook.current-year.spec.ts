import { SubjectNotebookController } from './subject-notebook.controller';

describe('SubjectNotebookController — curso académico operativo', () => {
  it('excluye asignaciones de cursos archivados del selector del cuaderno', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) };
    const controller = new SubjectNotebookController(
      dataSource as any,
      {} as any,
    );

    await controller.mySubjects({ user: { teacherId: 'teacher-1' } });

    const [sql, parameters] = dataSource.query.mock.calls[0];
    expect(sql).toContain('ay."isCurrent"=true');
    expect(sql).toContain('ay."isArchived"=false');
    expect(parameters).toEqual(['teacher-1']);
  });
});
