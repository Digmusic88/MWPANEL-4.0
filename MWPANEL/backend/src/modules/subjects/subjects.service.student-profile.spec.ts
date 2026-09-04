import { SubjectsService } from './subjects.service';
import { todayAtSchool } from '../academic-organization/academic-date.util';

describe('SubjectsService student profile subject scope', () => {
  const build = (subjectRows: Array<{ subjectId: string }> = []) => {
    const assignmentRepository = {
      query: jest.fn().mockResolvedValue(subjectRows),
    };
    const hydratedSubjects = [
      {
        id: '10000000-0000-4000-8000-000000000001',
        name: 'Matemáticas',
        course: { id: 'course-1', name: '6.º de Primaria' },
      },
    ];
    const subjectRepository = {
      find: jest.fn().mockResolvedValue(hydratedSubjects),
    };
    const classGroupRepository = {
      find: jest.fn(() => {
        throw new Error(
          'El perfil del alumno no debe resolver la pertenencia mediante ClassGroup.course',
        );
      }),
    };
    const service: any = Object.create(SubjectsService.prototype);
    service.assignmentRepository = assignmentRepository;
    service.subjectRepository = subjectRepository;
    service.classGroupRepository = classGroupRepository;
    return {
      service: service as SubjectsService,
      assignmentRepository,
      subjectRepository,
      classGroupRepository,
      hydratedSubjects,
    };
  };

  it('carga /api/subjects del alumno desde la pertenencia canónica activa y con vigencia', async () => {
    const subjectId = '10000000-0000-4000-8000-000000000001';
    const studentId = '20000000-0000-4000-8000-000000000002';
    const {
      service,
      assignmentRepository,
      subjectRepository,
      classGroupRepository,
      hydratedSubjects,
    } = build([{ subjectId }, { subjectId }]);

    await expect(service.findSubjectsByStudent(studentId)).resolves.toEqual(
      hydratedSubjects,
    );

    expect(classGroupRepository.find).not.toHaveBeenCalled();
    expect(assignmentRepository.query).toHaveBeenCalledTimes(1);
    const [sql, parameters] = assignmentRepository.query.mock.calls[0];
    expect(sql).toContain('FROM subject_group_memberships membership');
    expect(sql).toContain("membership.status = 'active'");
    expect(sql).toContain('membership."effectiveFrom" <= $2::date');
    expect(sql).toContain('$2::date < membership."effectiveTo"');
    expect(sql).toContain('academic_year."isCurrent" = true');
    expect(sql).toContain('academic_year."isArchived" = false');
    expect(sql).toContain('assignment."validFrom"');
    expect(sql).toContain('assignment."validTo"');
    expect(parameters).toEqual([studentId, todayAtSchool()]);

    const findOptions = subjectRepository.find.mock.calls[0][0];
    expect(findOptions.where.id.value).toEqual([subjectId]);
    expect(findOptions.relations).toEqual([
      'course',
      'course.cycle',
      'course.cycle.educationalLevel',
    ]);
  });

  it('mantiene el grupo base y la proyección exclusivamente como fallback legacy', async () => {
    const { service, assignmentRepository } = build();

    await service.findSubjectsByStudent(
      '20000000-0000-4000-8000-000000000002',
    );

    const sql = assignmentRepository.query.mock.calls[0][0];
    expect(sql).toContain('assignment."teachingAssignmentId" IS NULL');
    expect(sql).toContain(
      "COALESCE(assignment.\"organizationStatus\", 'legacy') = 'legacy'",
    );
    expect(sql).toContain(
      'FROM subject_group_memberships canonical_membership',
    );
    expect(sql).toContain('FROM subject_assignment_students projected_roster');
    expect(sql).toContain('FROM class_students base_member');
    expect(sql).toContain(
      'FROM subject_assignment_class_groups assignment_group',
    );
  });

  it('devuelve vacío sin intentar hidratar cuando no hay asignaturas vigentes', async () => {
    const { service, subjectRepository } = build();

    await expect(
      service.findSubjectsByStudent(
        '20000000-0000-4000-8000-000000000002',
      ),
    ).resolves.toEqual([]);

    expect(subjectRepository.find).not.toHaveBeenCalled();
  });
});
