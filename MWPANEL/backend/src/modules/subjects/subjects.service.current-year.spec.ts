import { SubjectsService } from './subjects.service';

describe('SubjectsService assignment academic-year visibility', () => {
  const build = () => {
    const assignments = { find: jest.fn().mockResolvedValue([]) };
    const service: any = Object.create(SubjectsService.prototype);
    service.assignmentRepository = assignments;
    return { service: service as SubjectsService, assignments };
  };

  it('limita las asignaciones docentes operativas al curso actual no archivado', async () => {
    const { service, assignments } = build();
    await service.findAssignmentsByTeacher('teacher-1');
    expect(assignments.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teacher: { id: 'teacher-1' },
          academicYear: { isCurrent: true, isArchived: false },
        },
      }),
    );
  });

  it('admite un curso histórico solo cuando se solicita expresamente', async () => {
    const { service, assignments } = build();
    await service.findAssignmentsByTeacher('teacher-1', 'year-history');
    expect(assignments.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          teacher: { id: 'teacher-1' },
          academicYear: { id: 'year-history' },
        },
      }),
    );
  });
});
