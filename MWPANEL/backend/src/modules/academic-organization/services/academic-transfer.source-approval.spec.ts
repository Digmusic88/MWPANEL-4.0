import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { MembershipDecision } from '../dto/academic-organization.dto';
import { AcademicTransferService } from './academic-transfer.service';

const requestRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'request-1',
  studentId: 'student-1',
  targetSubjectAssignmentId: 'target-group',
  sourceSubjectAssignmentIds: ['source-a', 'source-b'],
  academicYearId: 'year-1',
  effectiveFrom: '2026-09-07',
  requestedByUserId: 'target-teacher-user',
  previewHash: 'preview-hash',
  status: 'pending',
  version: 1,
  ...overrides,
});

const sourceDecision = (
  id: string,
  sourceId: string,
  approverUserId: string
) => ({
  id,
  transferRequestId: 'request-1',
  sourceSubjectAssignmentId: sourceId,
  requestedApproverUserId: approverUserId,
  cause: 'schedule_conflict',
  status: 'pending',
  version: 1,
});

describe('AcademicTransferService source-teacher workflow', () => {
  it('permite previsualizar cualquier alumno activo de la bolsa general', async () => {
    const executor = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM students st JOIN users')) {
          return [
            { id: 'student-1', displayName: 'Alumno Uno', isActive: true },
          ];
        }
        if (sql.includes('FROM subject_group_memberships\n       WHERE'))
          return [];
        if (sql.includes('FROM subject_group_memberships m')) return [];
        if (sql.includes('count(DISTINCT fs."familyId")'))
          return [{ count: 0 }];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const schedules = {
      getGroup: jest.fn().mockResolvedValue({
        id: 'target-group',
        name: 'Lengua A',
        subjectId: 'subject-1',
        subjectName: 'Lengua',
        teacherId: 'teacher-target',
        academicYearId: 'year-1',
        yearStartDate: '2026-09-01',
        yearEndDate: '2027-06-30',
        organizationStatus: 'active',
        organizationVersion: 2,
        validTo: '2027-06-30',
      }),
      previewStudentMembership: jest.fn().mockResolvedValue({ conflicts: [] }),
    } as any;
    const organization = {
      canManageGroup: jest.fn().mockResolvedValue(true),
    } as any;
    const service = new AcademicTransferService(
      { manager: executor } as any,
      schedules,
      organization,
      {} as any
    );

    await expect(
      service.preview(
        { id: 'target-teacher-user', role: UserRole.TEACHER },
        'target-group',
        { studentId: 'student-1', effectiveFrom: '2026-09-07' },
        executor
      )
    ).resolves.toEqual(
      expect.objectContaining({
        sourceGroupIds: [],
        directTransferAllowed: true,
      })
    );
    expect(
      executor.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('teacher_student_access')
      )
    ).toBe(false);
  });

  it('rechaza alumnado inactivo aunque el profesor gestione el grupo destino', async () => {
    const executor = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM students st JOIN users')) {
          return [
            { id: 'student-1', displayName: 'Alumno Uno', isActive: false },
          ];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const service = new AcademicTransferService(
      { manager: executor } as any,
      {
        getGroup: jest.fn().mockResolvedValue({
          id: 'target-group',
          academicYearId: 'year-1',
          yearStartDate: '2026-09-01',
          yearEndDate: '2027-06-30',
          organizationStatus: 'active',
        }),
      } as any,
      {
        canManageGroup: jest.fn().mockResolvedValue(true),
      } as any,
      {} as any
    );

    await expect(
      service.preview(
        { id: 'target-teacher-user', role: UserRole.TEACHER },
        'target-group',
        { studentId: 'student-1', effectiveFrom: '2026-09-07' },
        executor
      )
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reconoce como autoridad directa al profesor principal efectivo tras un relevo', async () => {
    const executor = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM students st JOIN users')) {
          return [
            { id: 'student-1', displayName: 'Alumno Uno', isActive: true },
          ];
        }
        if (sql.includes('FROM teacher_student_access tsa'))
          return [{ allowed: 1 }];
        if (sql.includes('FROM subject_group_memberships\n       WHERE'))
          return [];
        if (sql.includes('FROM subject_group_memberships m')) {
          expect(sql).toContain('LEFT JOIN LATERAL');
          expect(sql).toContain("sgt.role = 'primary'");
          return [
            {
              membershipId: 'membership-source',
              membershipVersion: 1,
              membershipStatus: 'active',
              membershipEffectiveFrom: '2026-09-01',
              membershipEffectiveTo: null,
              id: 'source-group',
              name: 'Lengua B',
              subjectId: 'subject-1',
              subjectName: 'Lengua',
              groupVersion: 4,
              teacherId: 'effective-teacher',
              teacherUserId: 'current-teacher-user',
              teacherName: 'Docente Vigente',
              sameSubject: true,
              scheduleConflict: false,
            },
          ];
        }
        if (sql.includes('count(DISTINCT fs."familyId")'))
          return [{ count: 0 }];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const service = new AcademicTransferService(
      { manager: executor } as any,
      {
        getGroup: jest.fn().mockResolvedValue({
          id: 'target-group',
          name: 'Lengua A',
          subjectId: 'subject-1',
          subjectName: 'Lengua',
          teacherId: 'effective-teacher',
          academicYearId: 'year-1',
          yearStartDate: '2026-09-01',
          yearEndDate: '2027-06-30',
          organizationStatus: 'active',
          organizationVersion: 2,
          validTo: '2027-06-30',
        }),
        previewStudentMembership: jest
          .fn()
          .mockResolvedValue({ conflicts: [] }),
      } as any,
      {
        canManageGroup: jest.fn().mockResolvedValue(true),
        getTeacherId: jest.fn().mockResolvedValue('effective-teacher'),
      } as any,
      {} as any
    );

    const preview = await service.preview(
      { id: 'current-teacher-user', role: UserRole.TEACHER },
      'target-group',
      { studentId: 'student-1', effectiveFrom: '2026-09-07' },
      executor
    );

    expect(preview.sourceGroupIds).toEqual(['source-group']);
    expect(preview.directTransferAllowed).toBe(true);
    expect(preview.requiresApproval).toBe(false);
    expect(
      executor.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('SELECT DISTINCT sa.id')
      )
    ).toBe(false);
  });

  it('trata otro grupo de la misma asignatura como origen aunque no haya choque horario', async () => {
    const executor = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM subject_group_memberships\n       WHERE'))
          return [];
        if (sql.includes('FROM students st JOIN users')) {
          return [
            { id: 'student-1', displayName: 'Alumno Uno', isActive: true },
          ];
        }
        if (sql.includes('FROM teacher_student_access'))
          return [{ allowed: 1 }];
        if (sql.includes('FROM subject_group_memberships m')) {
          return [
            {
              membershipId: 'membership-source',
              membershipVersion: 3,
              membershipStatus: 'active',
              membershipEffectiveFrom: '2026-09-01',
              membershipEffectiveTo: null,
              id: 'source-group',
              name: 'Lengua B',
              subjectId: 'subject-1',
              subjectName: 'Lengua',
              groupVersion: 4,
              teacherId: 'teacher-source',
              teacherUserId: 'source-teacher-user',
              teacherName: 'Docente Origen',
              sameSubject: true,
              scheduleConflict: false,
            },
          ];
        }
        if (sql.includes('SELECT DISTINCT sa.id')) return [];
        if (sql.includes('count(DISTINCT fs."familyId")'))
          return [{ count: 1 }];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const schedules = {
      getGroup: jest.fn().mockResolvedValue({
        id: 'target-group',
        name: 'Lengua A',
        subjectId: 'subject-1',
        subjectName: 'Lengua',
        teacherId: 'teacher-target',
        academicYearId: 'year-1',
        yearStartDate: '2026-09-01',
        yearEndDate: '2027-06-30',
        organizationStatus: 'active',
        organizationVersion: 2,
        validTo: '2027-06-30',
      }),
      previewStudentMembership: jest.fn().mockResolvedValue({ conflicts: [] }),
    } as any;
    const organization = {
      canManageGroup: jest.fn().mockResolvedValue(true),
      getTeacherId: jest.fn().mockResolvedValue('teacher-target'),
    } as any;
    const service = new AcademicTransferService(
      { manager: executor } as any,
      schedules,
      organization,
      {} as any
    );

    const preview = await service.preview(
      { id: 'target-teacher-user', role: UserRole.TEACHER },
      'target-group',
      { studentId: 'student-1', effectiveFrom: '2026-09-07' },
      executor
    );

    expect(preview.sourceGroupIds).toEqual(['source-group']);
    expect(preview.sourceGroups[0]).toEqual(
      expect.objectContaining({
        cause: 'same_subject',
        teacherUserId: 'source-teacher-user',
      })
    );
    expect(preview.requiresApproval).toBe(true);
    expect(preview.directTransferAllowed).toBe(false);
  });

  it('registra una decisión por origen y notifica a sus profesores al crear la solicitud', async () => {
    const request = requestRow();
    const decisions = [
      sourceDecision('decision-a', 'source-a', 'origin-a'),
      sourceDecision('decision-b', 'source-b', 'origin-b'),
    ];
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('INSERT INTO academic_transfer_requests'))
          return [request];
        if (
          sql.includes('INSERT INTO academic_transfer_request_source_decisions')
        )
          return [];
        if (
          sql.includes(
            'SELECT * FROM academic_transfer_request_source_decisions'
          )
        ) {
          return decisions;
        }
        if (sql.includes("SELECT id FROM users WHERE role = 'admin'")) {
          return [{ id: 'admin-user' }];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const commands = {
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicTransferService(
      {} as any,
      {} as any,
      {} as any,
      commands
    );
    const sources = [
      {
        id: 'source-a',
        name: 'Origen A',
        subjectId: 'subject-a',
        subjectName: 'A',
        groupVersion: 1,
        teacherId: 'teacher-a',
        teacherUserId: 'origin-a',
        teacherName: 'Origen A',
        cause: 'same_subject',
        memberships: [],
      },
      {
        id: 'source-b',
        name: 'Origen B',
        subjectId: 'subject-b',
        subjectName: 'B',
        groupVersion: 1,
        teacherId: 'teacher-b',
        teacherUserId: 'origin-b',
        teacherName: 'Origen B',
        cause: 'schedule_conflict',
        memberships: [],
      },
    ] as any;

    await (service as any).createApprovalRequest(
      manager,
      { id: 'target-teacher-user', role: UserRole.TEACHER },
      'target-group',
      {
        studentId: 'student-1',
        effectiveFrom: '2026-09-07',
        reason: 'Cambio solicitado por organización académica',
      },
      {
        previewHash: 'preview-hash',
        sourceGroupIds: ['source-a', 'source-b'],
        sourceGroups: sources,
        targetGroup: { academicYearId: 'year-1' },
      },
      { id: 'idem-1', requestHash: 'hash' }
    );

    const decisionInserts = manager.query.mock.calls.filter(call =>
      String(call[0]).includes(
        'INSERT INTO academic_transfer_request_source_decisions'
      )
    );
    expect(decisionInserts).toHaveLength(2);
    expect(commands.enqueue).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        payload: expect.objectContaining({
          recipientUserIds: expect.arrayContaining([
            'target-teacher-user',
            'origin-a',
            'origin-b',
            'admin-user',
          ]),
        }),
      })
    );
  });

  it('registra una aprobación parcial sin transferir hasta que decidan todos los orígenes', async () => {
    const decisions = [
      sourceDecision('decision-a', 'source-a', 'origin-a'),
      sourceDecision('decision-b', 'source-b', 'origin-b'),
    ];
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT * FROM academic_transfer_requests'))
          return [requestRow()];
        if (
          sql.includes(
            'SELECT * FROM academic_transfer_request_source_decisions'
          )
        ) {
          return decisions;
        }
        if (sql.includes("SET status = 'approved'")) {
          return [{ ...decisions[0], status: 'approved', version: 2 }];
        }
        if (sql.includes('SET version = version + 1')) return [{ version: 2 }];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicTransferService(
      dataSource,
      {} as any,
      {} as any,
      commands
    );
    const applySpy = jest.spyOn(service as any, 'applyTransfer');

    await expect(
      service.approve(
        { id: 'origin-a', role: UserRole.TEACHER },
        'request-1',
        {
          expectedVersion: 1,
          reason: 'Acepto el cambio al nuevo grupo docente',
        },
        'idempotency-approve-origin-a'
      )
    ).resolves.toEqual(
      expect.objectContaining({
        status: 'pending_approval',
        approvedSourceGroupIds: ['source-a'],
        pendingSourceGroupIds: ['source-b'],
        version: 2,
      })
    );
    expect(applySpy).not.toHaveBeenCalled();
  });

  it('impide que el profesor solicitante apruebe su propia solicitud', async () => {
    const decision = sourceDecision(
      'decision-a',
      'source-a',
      'target-teacher-user'
    );
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT * FROM academic_transfer_requests'))
          return [requestRow()];
        if (
          sql.includes(
            'SELECT * FROM academic_transfer_request_source_decisions'
          )
        ) {
          return [decision];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const service = new AcademicTransferService(
      { transaction: jest.fn(async (work: any) => work(manager)) } as any,
      {} as any,
      {} as any,
      {
        beginIdempotent: jest
          .fn()
          .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      } as any
    );

    await expect(
      service.approve(
        { id: 'target-teacher-user', role: UserRole.TEACHER },
        'request-1',
        { expectedVersion: 1, reason: 'Intento de aprobación del solicitante' },
        'idempotency-self-approval'
      )
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la última aprobación revalida con privilegio interno y transfiere atómicamente', async () => {
    const decision = sourceDecision('decision-a', 'source-a', 'origin-a');
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT * FROM academic_transfer_requests'))
          return [requestRow({ sourceSubjectAssignmentIds: ['source-a'] })];
        if (
          sql.includes(
            'SELECT * FROM academic_transfer_request_source_decisions'
          )
        ) {
          return [decision];
        }
        if (sql.includes("SET status = 'approved'")) {
          return [{ ...decision, status: 'approved', version: 2 }];
        }
        if (sql.includes('SELECT DISTINCT "subjectAssignmentId"')) {
          return [{ id: 'source-a' }];
        }
        if (sql.includes("SET status = 'completed'")) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const dataSource = {
      transaction: jest.fn(async (work: any) => work(manager)),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
    } as any;
    const service = new AcademicTransferService(
      dataSource,
      {} as any,
      {} as any,
      commands
    );
    const preview = {
      previewHash: 'preview-hash',
      targetGroup: { academicYearId: 'year-1', version: 2 },
      student: { id: 'student-1', displayName: 'Alumno Uno' },
      alreadyMember: false,
      conflicts: [],
      sourceGroupIds: ['source-a'],
      sourceGroups: [],
      requiresApproval: false,
      directTransferAllowed: true,
      targetHistoryOverlaps: [],
      affected: { groups: 2, teachers: 2, students: 1, families: 0 },
    };
    const previewSpy = jest
      .spyOn(service, 'preview')
      .mockResolvedValue(preview as any);
    const applySpy = jest
      .spyOn(service as any, 'applyTransfer')
      .mockResolvedValue({ status: 'completed', transferId: 'transfer-1' });

    await expect(
      service.approve(
        { id: 'origin-a', role: UserRole.TEACHER },
        'request-1',
        {
          expectedVersion: 1,
          reason: 'Apruebo el traslado al grupo solicitado',
        },
        'idempotency-final-source-approval'
      )
    ).resolves.toEqual({ status: 'completed', transferId: 'transfer-1' });
    expect(previewSpy).toHaveBeenCalledWith(
      { id: 'origin-a', role: UserRole.ADMIN },
      'target-group',
      { studentId: 'student-1', effectiveFrom: '2026-09-07' },
      manager
    );
    expect(commands.lockResources).toHaveBeenCalledWith(
      manager,
      expect.arrayContaining([
        'student:student-1',
        'group:target-group',
        'group:source-a',
      ])
    );
    expect(applySpy).toHaveBeenCalledWith(
      manager,
      { id: 'origin-a', role: UserRole.TEACHER },
      'target-group',
      expect.objectContaining({ decision: MembershipDecision.TRANSFER }),
      preview,
      expect.anything(),
      'request-1'
    );
  });

  it('el profesor de origen puede rechazar con motivo y no se toca ninguna matrícula', async () => {
    const decisions = [
      sourceDecision('decision-a', 'source-a', 'origin-a'),
      sourceDecision('decision-b', 'source-b', 'origin-b'),
    ];
    const rejected = {
      ...decisions[0],
      status: 'rejected',
      decisionReason: 'El alumno debe finalizar primero la evaluación actual',
      version: 2,
    };
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT * FROM academic_transfer_requests'))
          return [requestRow()];
        if (
          sql.includes(
            'SELECT * FROM academic_transfer_request_source_decisions'
          )
        ) {
          return decisions;
        }
        if (
          sql.includes(
            "academic_transfer_requests\n         SET status = 'rejected'"
          )
        ) {
          return [
            requestRow({
              status: 'rejected',
              version: 2,
              decisionReason: rejected.decisionReason,
            }),
          ];
        }
        if (sql.includes("SET status = 'rejected'")) return [rejected];
        if (sql.includes("SET status = 'cancelled'")) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      newCorrelationId: jest.fn().mockReturnValue('correlation-1'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicTransferService(
      { transaction: jest.fn(async (work: any) => work(manager)) } as any,
      {} as any,
      {} as any,
      commands
    );
    const applySpy = jest.spyOn(service as any, 'applyTransfer');

    await expect(
      service.reject(
        { id: 'origin-a', role: UserRole.TEACHER },
        'request-1',
        { expectedVersion: 1, reason: rejected.decisionReason },
        'idempotency-reject-origin-a'
      )
    ).resolves.toEqual(
      expect.objectContaining({ status: 'rejected', requestId: 'request-1' })
    );
    expect(applySpy).not.toHaveBeenCalled();
    expect(commands.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        entityType: 'academic_transfer_request_source_decision',
        action: 'rejected',
        reason: rejected.decisionReason,
      })
    );
  });

  it('marca stale y revierte la aprobación si el contexto cambia antes de la decisión final', async () => {
    const decision = sourceDecision('decision-a', 'source-a', 'origin-a');
    const manager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT * FROM academic_transfer_requests')) {
          return [requestRow({ sourceSubjectAssignmentIds: ['source-a'] })];
        }
        if (
          sql.includes(
            'SELECT * FROM academic_transfer_request_source_decisions'
          )
        ) {
          return [decision];
        }
        if (sql.includes("SET status = 'approved'")) {
          return [{ ...decision, status: 'approved', version: 2 }];
        }
        if (sql.includes('SELECT DISTINCT "subjectAssignmentId"')) {
          return [{ id: 'source-a' }];
        }
        if (sql.includes("SET status = 'stale'")) return [];
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as any;
    const commands = {
      beginIdempotent: jest
        .fn()
        .mockResolvedValue({ id: 'idem-1', requestHash: 'hash' }),
      lockResources: jest.fn().mockResolvedValue(undefined),
      newCorrelationId: jest.fn().mockReturnValue('correlation-stale'),
      appendAudit: jest.fn().mockResolvedValue('audit-1'),
      enqueue: jest.fn().mockResolvedValue('event-1'),
      completeIdempotent: jest.fn().mockResolvedValue(undefined),
    } as any;
    const service = new AcademicTransferService(
      { transaction: jest.fn(async (work: any) => work(manager)) } as any,
      {} as any,
      {} as any,
      commands
    );
    jest.spyOn(service, 'preview').mockResolvedValue({
      previewHash: 'changed-preview-hash',
      targetGroup: { academicYearId: 'year-1', version: 3 },
      student: { id: 'student-1', displayName: 'Alumno Uno' },
      alreadyMember: false,
      conflicts: [],
      sourceGroupIds: ['source-a'],
      sourceGroups: [],
      requiresApproval: false,
      directTransferAllowed: true,
      targetHistoryOverlaps: [],
      affected: { groups: 2, teachers: 2, students: 1, families: 0 },
    });
    const applySpy = jest.spyOn(service as any, 'applyTransfer');

    await expect(
      service.approve(
        { id: 'origin-a', role: UserRole.TEACHER },
        'request-1',
        {
          expectedVersion: 1,
          reason: 'Aprobación revisada por el profesor de origen',
        },
        'idempotency-stale-source-approval'
      )
    ).resolves.toEqual(
      expect.objectContaining({ status: 'stale', requestId: 'request-1' })
    );
    expect(applySpy).not.toHaveBeenCalled();
    expect(commands.completeIdempotent).toHaveBeenCalled();
  });
});
