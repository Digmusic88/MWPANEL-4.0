import { ClassGroupsService } from './class-groups.service';

describe('ClassGroupsService current academic-year visibility', () => {
  const build = () => {
    const repository = { find: jest.fn().mockResolvedValue([]) };
    const service = new ClassGroupsService(
      repository as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    return { service, repository };
  };

  it('filtra el listado operativo por año actual no archivado', async () => {
    const { service, repository } = build();
    await service.findAll(true);
    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { academicYear: { isCurrent: true, isArchived: false } },
      }),
    );
  });

  it('aplica el mismo filtro al buscar por tutor', async () => {
    const { service, repository } = build();
    await service.findByTutor('teacher-1', true);
    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tutor: { id: 'teacher-1' },
          academicYear: { isCurrent: true, isArchived: false },
        },
      }),
    );
  });

  it('mantiene la consulta histórica explícita por identificador de curso', async () => {
    const { service, repository } = build();
    await service.findByAcademicYear('year-history');
    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { academicYear: { id: 'year-history' } },
      }),
    );
  });
});
