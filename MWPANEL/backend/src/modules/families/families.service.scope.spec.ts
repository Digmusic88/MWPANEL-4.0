import { FamiliesService } from './families.service';

describe('FamiliesService relation redaction', () => {
  it('no serializa hermanos fuera de la bolsa docente', async () => {
    const familyRepository: any = {
      findOne: jest.fn().mockResolvedValue({ id: 'family-1' }),
    };
    const familyStudentRepository: any = {
      find: jest.fn().mockResolvedValue([
        { studentId: 'student-authorized', student: { id: 'student-authorized', user: { profile: { firstName: 'Visible' } } } },
        { studentId: 'student-sibling', student: { id: 'student-sibling', user: { profile: { firstName: 'Oculto' } } } },
      ]),
    };
    const service = new FamiliesService(
      familyRepository,
      familyStudentRepository,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const result: any = await service.findOneForStudentIds('family-1', ['student-authorized']);

    expect(result.students).toHaveLength(1);
    expect(result.students[0].student.id).toBe('student-authorized');
    expect(JSON.stringify(result)).not.toContain('student-sibling');
    expect(JSON.stringify(result)).not.toContain('Oculto');
  });
});
