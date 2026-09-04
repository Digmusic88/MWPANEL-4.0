import {
  resolveClonedAssignmentGroups,
  isCleanRolloverIntegrity,
  shiftAcademicYearDate,
  YearStructureRolloverService,
} from './year-structure-rollover.service';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { TutoringGroup } from '../../tutoring/entities/tutoring-group.entity';
import { EvaluationPeriod } from '../../evaluations/entities/evaluation-period.entity';
import { TeachingAssignmentAuthorization } from '../../academic-organization/entities/teaching-assignment.entity';
import { SubjectGroupTeacher } from '../../academic-organization/entities/subject-group-teacher.entity';

describe('resolveClonedAssignmentGroups', () => {
  const map = new Map([['g1', 'n1'], ['g2', 'n2']]);

  it('remapea las ids de grupo viejas a las nuevas', () => {
    const r = resolveClonedAssignmentGroups(['g1', 'g2'], null, map);
    expect(r.classGroupIds).toEqual(['n1', 'n2']);
    expect(r.legacyClassGroupId).toBeNull();
    expect(r.warning).toBeNull();
  });

  it('remapea el classGroupId legacy', () => {
    const r = resolveClonedAssignmentGroups([], 'g1', map);
    expect(r.legacyClassGroupId).toBe('n1');
    expect(r.classGroupIds).toEqual(['n1']);
    expect(r.warning).toBeNull();
  });

  it('descarta grupos no mapeables y avisa', () => {
    const r = resolveClonedAssignmentGroups(['g1', 'gX'], null, map);
    expect(r.classGroupIds).toEqual(['n1']);
    expect(r.warning).toMatch(/no mapeable|sin mapear/i);
  });

  it('sin grupos mapeables → classGroupIds vacío + warning', () => {
    const r = resolveClonedAssignmentGroups(['gX'], null, map);
    expect(r.classGroupIds).toEqual([]);
    expect(r.warning).toBeTruthy();
  });
});

describe('shiftAcademicYearDate', () => {
  it('desplaza el periodo al curso siguiente conservando mes y día', () => {
    const shifted = shiftAcademicYearDate(new Date('2026-03-28T00:00:00Z'), 1);
    expect(shifted.toISOString().slice(0, 10)).toBe('2027-03-28');
  });
});

describe('isCleanRolloverIntegrity', () => {
  const clean = {
    unlinkedAssignments: 0,
    unsafeGroups: 0,
    unsafeAuthorizations: 0,
    classStudents: 0,
    subjectStudents: 0,
    memberships: 0,
    scheduleSessions: 0,
  };

  it('solo acepta una estructura sin enlaces inseguros, alumnos ni sesiones', () => {
    expect(isCleanRolloverIntegrity(clean)).toBe(true);
    expect(isCleanRolloverIntegrity({ ...clean, scheduleSessions: 1 })).toBe(false);
    expect(isCleanRolloverIntegrity({ ...clean, memberships: 1 })).toBe(false);
    expect(isCleanRolloverIntegrity({ ...clean, unsafeAuthorizations: 1 })).toBe(false);
  });
});

describe('YearStructureRolloverService.getReadiness', () => {
  it('solo declara preparado un curso con grupos, asignaciones y periodos', async () => {
    const counts = new Map<any, number>([
      [ClassGroup, 6],
      [SubjectAssignment, 0],
      [EvaluationPeriod, 1],
      [TutoringGroup, 2],
    ]);
    const yearRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'target-year' }),
      manager: {
        getRepository: jest.fn((entity) => ({
          count: jest.fn().mockResolvedValue(counts.get(entity)),
        })),
        query: jest.fn().mockResolvedValue([
          {
            teachingAssignments: 1,
            linkedSubjectAssignments: 0,
            unlinkedSubjectAssignments: 0,
            draftSubjectAssignments: 0,
            safeDraftTeachingAssignments: 1,
          },
        ]),
      },
    };
    const service = new YearStructureRolloverService(yearRepo as any);

    await expect(service.getReadiness('target-year')).resolves.toEqual({
      ready: false,
      classGroups: 6,
      subjectAssignments: 0,
      evaluationPeriods: 1,
      tutoringGroups: 2,
      teachingAssignments: 1,
      linkedSubjectAssignments: 0,
      unlinkedSubjectAssignments: 0,
      safeDraft: false,
    });
  });
});

describe('YearStructureRolloverService.cloneStructure', () => {
  it('clona 2025-26→2026-27 como borrador enlazado y sin alumnos ni sesiones', async () => {
    const sourceYear = {
      id: 'source-year',
      startDate: new Date('2025-09-01T00:00:00Z'),
      endDate: new Date('2026-06-30T00:00:00Z'),
      isArchived: false,
    };
    const targetYear = {
      id: 'target-year',
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2027-06-30T00:00:00Z'),
      isArchived: false,
    };
    const sourceGroup = {
      id: 'source-group',
      name: '6º A',
      section: 'A',
      courses: [{ id: 'course-6' }],
      tutor: { id: 'tutor-1' },
    };
    const sourceAssignment = {
      id: 'source-subject-assignment',
      teacherId: 'teacher-1',
      subjectId: 'subject-1',
      classGroupId: 'source-group',
      classGroups: [sourceGroup],
      name: 'Matemáticas 6º A',
      weeklyHours: 5,
      notes: 'Estructura de referencia',
      teachingAssignmentId: 'source-teaching-assignment',
    };
    const sourceAuthorization = {
      id: 'source-teaching-assignment',
      academicYearId: 'source-year',
      teacherId: 'teacher-1',
      subjectId: 'subject-1',
      classGroupId: 'source-group',
      validFrom: '2025-09-01',
      validTo: '2026-06-30',
      status: 'active',
      canCreateGroups: true,
      canManageMemberships: true,
      canManageSchedule: true,
    };
    const queryCalls: Array<{ sql: string; params: any[] }> = [];

    const groupRepo = {
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        getCount: jest.fn().mockResolvedValue(0),
      })),
      find: jest.fn().mockResolvedValue([sourceGroup]),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'target-group' })),
    };
    const assignmentRepo = {
      count: jest.fn().mockResolvedValue(0),
      find: jest.fn().mockResolvedValue([sourceAssignment]),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'target-subject-assignment' })),
    };
    const teachingRepo = {
      count: jest.fn().mockResolvedValue(0),
      find: jest.fn().mockResolvedValue([sourceAuthorization]),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'target-teaching-assignment' })),
    };
    const groupTeacherRepo = {
      find: jest.fn().mockResolvedValue([
        {
          subjectAssignmentId: 'source-subject-assignment',
          teacherId: 'teacher-1',
          role: 'primary',
          status: 'active',
        },
      ]),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'target-group-teacher' })),
    };
    const tutoringRepo = {
      count: jest.fn().mockResolvedValue(1),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'target-tutoring' })),
    };
    const periodRepo = {
      find: jest
        .fn()
        .mockResolvedValueOnce([
          {
            name: 'Primera evaluación',
            type: 'first',
            startDate: new Date('2025-09-01T00:00:00Z'),
            endDate: new Date('2025-12-19T00:00:00Z'),
          },
        ])
        .mockResolvedValueOnce([]),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 'target-period' })),
    };
    const repositories = new Map<any, any>([
      [ClassGroup, groupRepo],
      [SubjectAssignment, assignmentRepo],
      [TeachingAssignmentAuthorization, teachingRepo],
      [SubjectGroupTeacher, groupTeacherRepo],
      [TutoringGroup, tutoringRepo],
      [EvaluationPeriod, periodRepo],
    ]);
    const manager = {
      getRepository: jest.fn((entity) => repositories.get(entity)),
      query: jest.fn(async (sql: string, params: any[] = []) => {
        queryCalls.push({ sql, params });
        if (sql.includes('FROM teaching_assignment_class_groups')) {
          return [
            {
              teachingAssignmentId: 'source-teaching-assignment',
              classGroupId: 'source-group',
            },
          ];
        }
        if (sql.includes('FROM teaching_assignment_time_slots')) {
          return [
            {
              teachingAssignmentId: 'source-teaching-assignment',
              timeSlotId: 'time-slot-1',
            },
          ];
        }
        if (sql.includes('FROM teaching_assignment_classrooms')) {
          return [
            {
              teachingAssignmentId: 'source-teaching-assignment',
              classroomId: 'classroom-1',
            },
          ];
        }
        if (sql.includes('AS "unlinkedAssignments"')) {
          return [
            {
              unlinkedAssignments: 0,
              unsafeGroups: 0,
              unsafeAuthorizations: 0,
              classStudents: 0,
              subjectStudents: 0,
              memberships: 0,
              scheduleSessions: 0,
            },
          ];
        }
        return [];
      }),
    };
    const yearRepo = {
      findOne: jest.fn(async ({ where: { id } }) =>
        id === 'source-year' ? sourceYear : targetYear,
      ),
      manager: {
        transaction: jest.fn(async (work) => work(manager)),
      },
    };
    const service = new YearStructureRolloverService(yearRepo as any);

    const result = await service.cloneStructure('source-year', 'target-year');

    expect(teachingRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        academicYearId: 'target-year',
        classGroupId: 'target-group',
        validFrom: '2026-09-01',
        validTo: '2027-06-30',
        status: 'draft',
        canCreateGroups: false,
        canManageMemberships: false,
        canManageSchedule: false,
      }),
    );
    expect(assignmentRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        academicYearId: 'target-year',
        teachingAssignmentId: 'target-teaching-assignment',
        organizationStatus: 'draft',
        classGroups: [{ id: 'target-group' }],
      }),
    );
    expect(assignmentRepo.create.mock.calls[0][0]).not.toHaveProperty('students');
    expect(tutoringRepo.create).not.toHaveBeenCalled();
    expect(queryCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sql: expect.stringContaining('INSERT INTO teaching_assignment_class_groups'),
          params: ['target-teaching-assignment', ['target-group']],
        }),
        expect.objectContaining({
          sql: expect.stringContaining('INSERT INTO teaching_assignment_time_slots'),
          params: ['target-teaching-assignment', ['time-slot-1']],
        }),
        expect.objectContaining({
          sql: expect.stringContaining('INSERT INTO teaching_assignment_classrooms'),
          params: ['target-teaching-assignment', ['classroom-1']],
        }),
      ]),
    );
    expect(
      queryCalls.some(({ sql }) =>
        /^\s*INSERT INTO (schedule_sessions|subject_group_memberships|class_students|subject_assignment_students)/.test(
          sql,
        ),
      ),
    ).toBe(false);
    expect(result).toEqual(
      expect.objectContaining({
        classGroups: 1,
        subjectAssignments: 1,
        teachingAssignments: 1,
        tutoringGroups: 0,
        students: 0,
        memberships: 0,
        scheduleSessions: 0,
        status: 'draft',
        capabilitiesEnabled: false,
      }),
    );
  });
});
