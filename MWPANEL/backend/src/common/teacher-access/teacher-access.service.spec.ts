import { TeacherAccessService } from './teacher-access.service';

jest.mock('../../modules/schedules/schedule-occurrence.util', () => ({
  scheduleSessionOccursOnDate: jest.fn().mockReturnValue(true),
}));
const expectCurrentAcademicScope = (sql: string) => {
  expect(sql).toContain('ay."isCurrent" = true');
  expect(sql).toContain('ay."isArchived" = false');
  expect(sql).toContain('$2::date BETWEEN ay."startDate" AND ay."endDate"');
  expect(sql).toContain(
    `COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')`
  );
  expect(sql).toContain('sa."archivedAt" IS NULL');
  expect(sql).toContain('$2::date >= COALESCE(sa."validFrom", ay."startDate")');
  expect(sql).toContain('$2::date <= COALESCE(sa."validTo", ay."endDate")');
};

const expectCanonicalTeacherPrecedence = (sql: string) => {
  expect(sql).toContain('FROM subject_group_teachers scoped_teacher');
  expect(sql).toContain('scoped_teacher."teacherId" = scope_teacher.id');
  expect(sql).toContain("scoped_teacher.status = 'active'");
  expect(sql).toContain('scoped_teacher."effectiveFrom" <= $2::date');
  expect(sql).toContain('$2::date < scoped_teacher."effectiveTo"');
  expect(sql).toContain('sa."teacherId" = scope_teacher.id');
  expect(sql).toContain('NOT EXISTS (');
  expect(sql).toContain('FROM subject_group_teachers canonical_teacher');
  expect(sql).toContain('canonical_teacher."subjectAssignmentId" = sa.id');
};

describe('TeacherAccessService academic scope', () => {
  it('uses effective canonical teachers and only falls back to the legacy owner for groups without canonical teachers', async () => {
    const studentRepository: any = {
      query: jest.fn().mockResolvedValue([{ id: 'co-taught-group' }]),
    };
    const service = new TeacherAccessService(studentRepository, {} as any);

    await expect(
      service.getAccessibleSubjectAssignmentIds('teacher-user')
    ).resolves.toEqual(['co-taught-group']);

    const [sql, parameters] = studentRepository.query.mock.calls[0];
    expectCurrentAcademicScope(sql);
    expectCanonicalTeacherPrecedence(sql);
    expect(parameters[0]).toBe('teacher-user');
    expect(parameters[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('applies the same current/co-teacher/legacy-fallback scope when deriving subject ids', async () => {
    const studentRepository: any = {
      query: jest.fn().mockResolvedValue([{ id: 'subject-co-taught' }]),
    };
    const service = new TeacherAccessService(studentRepository, {} as any);

    await expect(
      service.getAccessibleSubjectIds('teacher-user')
    ).resolves.toEqual(['subject-co-taught']);

    const [sql, parameters] = studentRepository.query.mock.calls[0];
    expect(sql).toContain('SELECT DISTINCT sa."subjectId" AS id');
    expectCurrentAcademicScope(sql);
    expectCanonicalTeacherPrecedence(sql);
    expect(parameters[0]).toBe('teacher-user');
    expect(parameters[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('limits class groups to the current year and includes effective co-teaching assignments', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockResolvedValue([{ id: 'class-co-taught' }]),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.getAccessibleClassGroupIds('teacher-user')
    ).resolves.toEqual(['class-co-taught']);

    const [sql, parameters] = classGroupRepository.query.mock.calls[0];
    expect(sql).toContain('class_year."isCurrent" = true');
    expect(sql).toContain('class_year."isArchived" = false');
    expect(sql).toContain(
      '$2::date BETWEEN class_year."startDate" AND class_year."endDate"'
    );
    expectCurrentAcademicScope(sql);
    expectCanonicalTeacherPrecedence(sql);
    expect(sql).toContain('FROM subject_assignment_class_groups sacg');
    expect(sql).not.toContain('class_group_courses');
    expect(sql).not.toContain('FROM student_subject_assignments');
    expect(parameters[0]).toBe('teacher-user');
    expect(parameters[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('derives tutorías only from class_groups.tutorId in the current active year', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockResolvedValue([{ id: 'group-4' }]),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.getTutoredClassGroupIds('teacher-user')
    ).resolves.toEqual(['group-4']);

    const [sql, parameters] = classGroupRepository.query.mock.calls[0];
    expect(sql).toContain('tutor.id = class_group."tutorId"');
    expect(sql).toContain('tutor."userId" = $1');
    expect(sql).toContain('academic_year."isCurrent" = true');
    expect(sql).toContain('academic_year."isArchived" = false');
    expect(sql).not.toContain('subject_assignments');
    expect(parameters[0]).toBe('teacher-user');
    expect(parameters[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('cuando no hay horario, exige tutoría real y pertenencia del alumno al grupo', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) return [];
        if (sql.includes('FROM class_groups class_group')) {
          return [{ userId: 'teacher-user' }];
        }
        if (sql.includes('SELECT EXISTS')) return [{ belongs: true }];
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.canTeacherManageStudentAttendanceInClassGroup(
        'teacher-user',
        'group-4',
        'student-1',
        '2026-09-02'
      )
    ).resolves.toBe(true);

    const membershipCall = classGroupRepository.query.mock.calls.find(
      ([sql]: [string]) => sql.includes('SELECT EXISTS')
    );
    expect(membershipCall[0]).toContain('cs."classId" = $1');
    expect(membershipCall[0]).toContain('cs."studentId" = $2');
    expect(membershipCall[1]).toEqual(['group-4', 'student-1']);
  });

  it('rechaza a un profesor que no pertenece al grupo aunque el alumno sí', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) return [];
        if (sql.includes('FROM class_groups class_group')) {
          return [{ userId: 'otro-profesor' }];
        }
        return [{ belongs: true }];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.canTeacherManageStudentAttendanceInClassGroup(
        'teacher-user',
        'group-4',
        'student-1',
        '2026-09-02'
      )
    ).resolves.toBe(false);
  });

  it('autoriza al profesor de primera hora aunque no sea el tutor del grupo', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) {
          return [
            {
              subjectAssignmentId: 'sa-1st',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
          ];
        }
        if (sql.includes('FROM subject_assignments sa')) {
          return [{ userId: 'teacher-user' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.canTeacherTutorClassGroup('teacher-user', 'group-4', '2026-09-02')
    ).resolves.toBe(true);
  });

  it('cae al tutor cuando el grupo no tiene horario cargado ese día', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) return [];
        if (sql.includes('FROM class_groups class_group')) {
          return [{ userId: 'teacher-user' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.canTeacherTutorClassGroup('teacher-user', 'group-4', '2026-09-02')
    ).resolves.toBe(true);
  });

  it('envía la solicitud al tutor y al profesor de primera hora sin duplicarlos', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) {
          return [
            {
              subjectAssignmentId: 'sa-1st',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
          ];
        }
        if (sql.includes('FROM subject_assignments sa')) {
          return [{ userId: 'first-period-user' }];
        }
        if (sql.includes('FROM class_groups class_group')) {
          return [{ userId: 'tutor-user' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.getAttendanceRequestReviewerUserIds(
        'group-4',
        '2026-09-02'
      )
    ).resolves.toEqual(['first-period-user', 'tutor-user']);

    classGroupRepository.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM schedule_sessions ss')) {
        return [
          {
            subjectAssignmentId: 'sa-1st',
            startTime: '09:00:00',
            endTime: '10:00:00',
            timeSlotOrder: 1,
          },
        ];
      }
      if (sql.includes('FROM subject_assignments sa')) {
        return [{ userId: 'same-user' }];
      }
      if (sql.includes('FROM class_groups class_group')) {
        return [{ userId: 'same-user' }];
      }
      return [];
    });
    await expect(
      service.getAttendanceRequestReviewerUserIds(
        'group-4',
        '2026-09-02'
      )
    ).resolves.toEqual(['same-user']);
  });

  it('en empate, el primero que ya escribió un registro bloquea al resto', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) {
          return [
            {
              subjectAssignmentId: 'sa-a',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
            {
              subjectAssignmentId: 'sa-b',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
          ];
        }
        if (sql.includes('FROM subject_assignments sa')) {
          return [{ userId: 'teacher-a' }, { userId: 'teacher-b' }];
        }
        if (sql.includes('FROM attendance_records ar')) {
          return [{ markedById: 'teacher-a' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.canTeacherTutorClassGroup('teacher-a', 'group-4', '2026-09-02')
    ).resolves.toBe(true);
    await expect(
      service.canTeacherTutorClassGroup('teacher-b', 'group-4', '2026-09-02')
    ).resolves.toBe(false);
  });

  it('en empate sin ningún registro previo, cualquiera de los empatados puede escribir', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) {
          return [
            {
              subjectAssignmentId: 'sa-a',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
            {
              subjectAssignmentId: 'sa-b',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
          ];
        }
        if (sql.includes('FROM subject_assignments sa')) {
          return [{ userId: 'teacher-a' }, { userId: 'teacher-b' }];
        }
        if (sql.includes('FROM attendance_records ar')) return [];
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    await expect(
      service.canTeacherTutorClassGroup('teacher-b', 'group-4', '2026-09-02')
    ).resolves.toBe(true);
  });

  it('prefers active effective canonical memberships and gates every legacy roster fallback on their total absence', async () => {
    const studentRepository: any = {
      query: jest.fn().mockResolvedValue([{ id: 'student-canonical' }]),
    };
    const service = new TeacherAccessService(studentRepository, {} as any);

    await expect(
      service.getAccessibleStudentIds('teacher-user')
    ).resolves.toEqual(['student-canonical']);

    const [sql, parameters] = studentRepository.query.mock.calls[0];
    expectCurrentAcademicScope(sql);
    expectCanonicalTeacherPrecedence(sql);
    expect(sql).toContain('FROM subject_group_memberships membership');
    expect(sql).toContain('membership."studentId" = s.id');
    expect(sql).toContain("membership.status = 'active'");
    expect(sql).toContain('membership."effectiveFrom" <= $2::date');
    expect(sql).toContain('$2::date < membership."effectiveTo"');
    expect(sql).toContain(
      'FROM subject_group_memberships canonical_membership'
    );
    expect(sql).toContain('canonical_membership."subjectAssignmentId" = sa.id');
    expect(sql).toContain('FROM subject_assignment_students projected_roster');
    expect(sql).toContain('FROM class_students legacy_cs');
    expect(sql).not.toContain('FROM student_subject_assignments');
    expect(sql).toContain('su."isActive" = true');
    expect(sql).toContain('tsa."isActive" = true');
    expect(parameters[0]).toBe('teacher-user');
    expect(parameters[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('fails closed for foreign identifiers instead of widening the teacher scope (IDOR)', async () => {
    const studentRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT DISTINCT s.id'))
          return [{ id: 'student-own' }];
        if (sql.includes('SELECT DISTINCT sa."subjectId"'))
          return [{ id: 'subject-own' }];
        if (sql.includes('SELECT sa.id')) return [{ id: 'group-own' }];
        return [];
      }),
    };
    const classGroupRepository: any = {
      query: jest.fn().mockResolvedValue([{ id: 'class-own' }]),
    };
    const service = new TeacherAccessService(
      studentRepository,
      classGroupRepository
    );

    await expect(
      service.canTeacherAccessStudent('teacher-user', 'student-foreign')
    ).resolves.toBe(false);
    await expect(
      service.canTeacherAccessSubjectAssignment('teacher-user', 'group-foreign')
    ).resolves.toBe(false);
    await expect(
      service.canTeacherAccessSubject('teacher-user', 'subject-foreign')
    ).resolves.toBe(false);
    await expect(
      service.canTeacherAccessClassGroup('teacher-user', 'class-foreign')
    ).resolves.toBe(false);

    await expect(
      service.canTeacherAccessStudent('teacher-user', 'student-own')
    ).resolves.toBe(true);
    await expect(
      service.canTeacherAccessSubjectAssignment('teacher-user', 'group-own')
    ).resolves.toBe(true);
    await expect(
      service.canTeacherAccessSubject('teacher-user', 'subject-own')
    ).resolves.toBe(true);
    await expect(
      service.canTeacherAccessClassGroup('teacher-user', 'class-own')
    ).resolves.toBe(true);
  });

  it('checks curriculum access as one effective teacher-subject-student relation (co-teacher and IDOR)', async () => {
    const studentRepository: any = {
      query: jest
        .fn()
        .mockResolvedValueOnce([{ allowed: true }])
        .mockResolvedValueOnce([{ allowed: false }]),
    };
    const service = new TeacherAccessService(studentRepository, {} as any);

    await expect(
      service.canTeacherAccessStudentForSubject(
        'co-teacher-user',
        'student-in-group',
        'subject-in-group',
        'current-year'
      )
    ).resolves.toBe(true);
    await expect(
      service.canTeacherAccessStudentForSubject(
        'co-teacher-user',
        'student-foreign',
        'subject-in-group',
        'current-year'
      )
    ).resolves.toBe(false);

    const [sql, parameters] = studentRepository.query.mock.calls[0];
    expect(sql).toContain('target_user."isActive" = true');
    expect(sql).toContain('sa."subjectId" = $3');
    expect(sql).toContain('ay.id = $4');
    expect(sql).toContain('$5::date BETWEEN ay."startDate" AND ay."endDate"');
    expect(sql).toContain(
      `COALESCE(sa."organizationStatus", 'legacy') IN ('active', 'legacy')`
    );
    expect(sql).toContain('sa."archivedAt" IS NULL');
    expect(sql).toContain(
      '$5::date >= COALESCE(sa."validFrom", ay."startDate")'
    );
    expect(sql).toContain('$5::date <= COALESCE(sa."validTo", ay."endDate")');
    expect(sql).toContain('FROM subject_group_teachers scoped_teacher');
    expect(sql).toContain('scoped_teacher."teacherId" = scope_teacher.id');
    expect(sql).toContain("scoped_teacher.status = 'active'");
    expect(sql).toContain('scoped_teacher."effectiveFrom" <= $5::date');
    expect(sql).toContain('$5::date < scoped_teacher."effectiveTo"');
    expect(sql).toContain('FROM subject_group_teachers canonical_teacher');
    expect(sql).toContain('FROM subject_group_memberships membership');
    expect(sql).toContain("membership.status = 'active'");
    expect(sql).toContain('membership."effectiveFrom" <= $5::date');
    expect(sql).toContain('$5::date < membership."effectiveTo"');
    expect(sql).toContain(
      'FROM subject_group_memberships canonical_membership'
    );
    expect(sql).toContain('JOIN class_students tutor_student');
    expect(sql).not.toContain('FROM student_subject_assignments');
    expect(parameters.slice(0, 4)).toEqual([
      'co-teacher-user',
      'student-in-group',
      'subject-in-group',
      'current-year',
    ]);
    expect(parameters[4]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('keeps user lookup closed to self when the teacher has no accessible students', async () => {
    const studentRepository: any = { query: jest.fn().mockResolvedValue([]) };
    const service = new TeacherAccessService(studentRepository, {} as any);

    await expect(service.getAccessibleUserIds('teacher-user')).resolves.toEqual(
      ['teacher-user']
    );
    expect(studentRepository.query).toHaveBeenCalledTimes(1);
  });

  it('fails closed without identifiers and does not query either repository', async () => {
    const studentRepository: any = { query: jest.fn() };
    const classGroupRepository: any = { query: jest.fn() };
    const service = new TeacherAccessService(
      studentRepository,
      classGroupRepository
    );

    await expect(service.getAccessibleStudentIds('')).resolves.toEqual([]);
    await expect(service.getAccessibleClassGroupIds('')).resolves.toEqual([]);
    await expect(
      service.getAccessibleSubjectAssignmentIds('')
    ).resolves.toEqual([]);
    await expect(service.getAccessibleSubjectIds('')).resolves.toEqual([]);
    await expect(
      service.canTeacherAccessStudent('', 'student-1')
    ).resolves.toBe(false);
    await expect(
      service.canTeacherAccessStudentForSubject(
        '',
        'student-1',
        'subject-1',
        'year-1'
      )
    ).resolves.toBe(false);
    expect(studentRepository.query).not.toHaveBeenCalled();
    expect(classGroupRepository.query).not.toHaveBeenCalled();
  });
});
describe('TeacherAccessService.getFirstPeriodTeacherUserIds', () => {
  it('usa el horario y elige la sesión con menor timeSlot.order cuando hay una única sesión más temprana', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) {
          return [
            {
              subjectAssignmentId: 'sa-2nd',
              startTime: '10:00:00',
              endTime: '11:00:00',
              timeSlotOrder: 2,
            },
            {
              subjectAssignmentId: 'sa-1st',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
          ];
        }
        if (sql.includes('FROM subject_assignments sa')) {
          return [{ userId: 'teacher-first-period' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    const result = await service.getFirstPeriodTeacherUserIds(
      'group-1',
      '2026-09-02' // miércoles
    );

    expect(result).toEqual({
      teacherUserIds: ['teacher-first-period'],
      source: 'schedule',
    });
    const teacherLookupCall = classGroupRepository.query.mock.calls.find(
      ([sql]: [string]) => sql.includes('FROM subject_assignments sa')
    );
    expect(teacherLookupCall[1]).toEqual([['sa-1st'], '2026-09-02']);
  });

  it('cae al tutor cuando no hay ninguna sesión de horario ese día', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) return [];
        if (sql.includes('FROM class_groups class_group')) {
          return [{ userId: 'tutor-user' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    const result = await service.getFirstPeriodTeacherUserIds(
      'group-1',
      '2026-09-02'
    );

    expect(result).toEqual({
      teacherUserIds: ['tutor-user'],
      source: 'fallback-tutor',
    });
  });

  it('devuelve todos los profesores empatados en la primera hora', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM schedule_sessions ss')) {
          return [
            {
              subjectAssignmentId: 'sa-a',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
            {
              subjectAssignmentId: 'sa-b',
              startTime: '09:00:00',
              endTime: '10:00:00',
              timeSlotOrder: 1,
            },
          ];
        }
        if (sql.includes('FROM subject_assignments sa')) {
          return [{ userId: 'teacher-a' }, { userId: 'teacher-b' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    const result = await service.getFirstPeriodTeacherUserIds(
      'group-1',
      '2026-09-02'
    );

    expect(result.source).toBe('schedule');
    expect(result.teacherUserIds.sort()).toEqual(['teacher-a', 'teacher-b']);
    const teacherLookupCall = classGroupRepository.query.mock.calls.find(
      ([sql]: [string]) => sql.includes('FROM subject_assignments sa')
    );
    expect(teacherLookupCall[1][0].sort()).toEqual(['sa-a', 'sa-b']);
  });

  it('no consulta el horario en fin de semana y cae directo al tutor', async () => {
    const classGroupRepository: any = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        if (sql.includes('FROM class_groups class_group')) {
          return [{ userId: 'tutor-user' }];
        }
        return [];
      }),
    };
    const service = new TeacherAccessService({} as any, classGroupRepository);

    // 2026-09-05 es sábado
    const result = await service.getFirstPeriodTeacherUserIds(
      'group-1',
      '2026-09-05'
    );

    expect(result).toEqual({
      teacherUserIds: ['tutor-user'],
      source: 'fallback-tutor',
    });
    expect(
      classGroupRepository.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('FROM schedule_sessions ss')
      )
    ).toBe(false);
  });
});
