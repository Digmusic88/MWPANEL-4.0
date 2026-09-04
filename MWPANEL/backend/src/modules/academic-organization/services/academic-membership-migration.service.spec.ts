import { ConflictException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { MembershipMigrationResolutionAction } from '../dto/academic-membership-migration.dto';
import { AcademicMembershipMigrationService } from './academic-membership-migration.service';

const uuid = (suffix: string) =>
  `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;

const actor = { id: uuid('1'), role: UserRole.ADMIN };

const issue = (overrides: Record<string, unknown> = {}) => ({
  id: uuid('10'),
  sourceTable: 'student_subject_assignments',
  sourceRecordId: uuid('11'),
  issueReason: 'no_matching_subject_assignment',
  details: {
    studentId: uuid('12'),
    teacherId: uuid('13'),
    subjectId: uuid('14'),
    classGroupId: uuid('15'),
    academicYearId: uuid('16'),
    candidateCount: 0,
  },
  status: 'open',
  createdAt: new Date('2026-09-01T10:00:00Z'),
  studentId: uuid('12'),
  studentName: 'Alumno histórico',
  studentUserId: uuid('17'),
  studentAccountActive: true,
  teacherId: uuid('13'),
  teacherName: 'Docente de Violín',
  teacherUserId: uuid('18'),
  subjectId: uuid('14'),
  subjectName: 'Violín - Grupo 5',
  courseName: '1º ESO',
  classGroupId: uuid('15'),
  classGroupName: 'Grupo 5',
  academicYearId: uuid('16'),
  academicYearName: '2025-2026',
  academicYearStart: new Date('2025-06-30T22:00:00.000Z'),
  academicYearEnd: new Date('2026-06-29T22:00:00.000Z'),
  sourceCreatedAt: new Date('2025-09-01T10:00:00Z'),
  sourceUpdatedAt: new Date('2025-09-01T10:00:00Z'),
  weeklyHours: 1,
  ...overrides,
});

describe('AcademicMembershipMigrationService', () => {
  const manager = { query: jest.fn() };
  const dataSource = {
    manager,
    query: jest.fn(),
    transaction: jest.fn(async callback => callback(manager)),
  };
  const commands = {
    beginIdempotent: jest.fn(),
    completeIdempotent: jest.fn(),
    lockResources: jest.fn(),
    newCorrelationId: jest.fn(() => uuid('99')),
    appendAudit: jest.fn(),
    enqueue: jest.fn(),
  };
  const schedules = { previewStudentMembership: jest.fn() };
  const organization = {
    createTeachingAssignmentInTransaction: jest.fn(),
    createGroupInTransaction: jest.fn(),
  };
  let service: AcademicMembershipMigrationService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AcademicMembershipMigrationService(
      dataSource as any,
      commands as any,
      schedules as any,
      organization as any
    );
  });

  it('rechaza en servidor cualquier resolución que no proceda de ADMIN', async () => {
    await expect(
      service.preview({ id: uuid('2'), role: UserRole.TEACHER }, uuid('10'), {
        action: MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
        effectiveFrom: '2025-07-01',
        reason: 'Regularización histórica autorizada',
      })
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('previsualiza un curso terminado como historial [inicio, día posterior al fin) sin reactivar cuentas', async () => {
    const inactive = issue({
      id: uuid('20'),
      sourceRecordId: uuid('21'),
      studentId: uuid('22'),
      studentName: 'Alumno inactivo',
      studentAccountActive: false,
      details: {
        studentId: uuid('22'),
        teacherId: uuid('13'),
        subjectId: uuid('14'),
        classGroupId: uuid('15'),
        academicYearId: uuid('16'),
        candidateCount: 0,
      },
    });
    (service as any).loadIssue = jest.fn().mockResolvedValue(issue());
    (service as any).loadCompatibleGroups = jest.fn().mockResolvedValue([]);
    (service as any).loadEquivalentIssues = jest
      .fn()
      .mockResolvedValue([issue(), inactive]);
    (service as any).findMembershipBlockers = jest.fn().mockResolvedValue([]);

    const preview = await service.preview(actor, uuid('10'), {
      action: MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
      effectiveFrom: '2025-07-01',
      reason: 'Regularización histórica autorizada',
    });

    expect(preview.historicalResolution).toBe(true);
    expect(preview.effectiveTo).toBe('2026-07-01');
    expect(preview.affected).toMatchObject({
      issues: 2,
      students: 2,
      inactiveStudentAccounts: 1,
      membershipsToCreate: 2,
      createsTeachingAssignment: true,
      createsTeachingGroup: true,
    });
    expect(preview.blockers).toEqual([]);
    expect(preview.warnings.join(' ')).toContain('sin reactivar');
    expect(preview.canConfirm).toBe(true);
  });

  it('bloquea un grupo existente que no cubre todo el intervalo histórico', async () => {
    (service as any).loadIssue = jest.fn().mockResolvedValue(issue());
    (service as any).loadCompatibleGroups = jest.fn().mockResolvedValue([
      {
        id: uuid('40'),
        name: 'Violín - Grupo 5',
        organizationStatus: 'finalized',
        organizationVersion: 4,
        validFrom: '2025-07-01',
        validTo: '2026-03-31',
        teacherId: uuid('13'),
        teacherName: 'Docente de Violín',
        subjectId: uuid('14'),
        subjectName: 'Violín - Grupo 5',
        courseName: '1º ESO',
        classGroupId: uuid('15'),
        classGroupName: 'Grupo 5',
        academicYearId: uuid('16'),
      },
    ]);
    (service as any).loadEquivalentIssues = jest
      .fn()
      .mockResolvedValue([issue()]);
    (service as any).findMembershipBlockers = jest.fn().mockResolvedValue([]);
    (service as any).findScheduleBlockers = jest.fn().mockResolvedValue([]);

    const preview = await service.preview(actor, uuid('10'), {
      action: MembershipMigrationResolutionAction.ASSIGN_EXISTING_GROUP,
      targetSubjectAssignmentId: uuid('40'),
      effectiveFrom: '2025-07-01',
      reason: 'Regularización histórica autorizada',
    });

    expect(preview.effectiveTo).toBe('2026-07-01');
    expect(preview.blockers).toContainEqual(
      expect.objectContaining({
        code: 'EFFECTIVE_DATE_OUTSIDE_TARGET_GROUP',
      })
    );
    expect(preview.canConfirm).toBe(false);
  });

  it('invalida el preview si cambia la carga semanal de la fuente legacy', async () => {
    (service as any).loadCompatibleGroups = jest.fn().mockResolvedValue([]);
    (service as any).findMembershipBlockers = jest.fn().mockResolvedValue([]);
    (service as any).loadIssue = jest.fn().mockResolvedValue(issue());
    (service as any).loadEquivalentIssues = jest
      .fn()
      .mockResolvedValue([issue()]);

    const first = await service.preview(actor, uuid('10'), {
      action: MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
      effectiveFrom: '2025-07-01',
      reason: 'Regularización histórica autorizada',
    });

    (service as any).loadIssue.mockResolvedValue(issue({ weeklyHours: 2 }));
    (service as any).loadEquivalentIssues.mockResolvedValue([
      issue({ weeklyHours: 2 }),
    ]);
    const changed = await service.preview(actor, uuid('10'), {
      action: MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
      effectiveFrom: '2025-07-01',
      reason: 'Regularización histórica autorizada',
    });

    expect(changed.previewHash).not.toBe(first.previewHash);
  });

  it('reconstruye el nombre y la carga legacy y silencia las notificaciones de alta histórica', async () => {
    organization.createTeachingAssignmentInTransaction.mockResolvedValue({
      id: uuid('30'),
    });
    organization.createGroupInTransaction.mockResolvedValue({
      id: uuid('31'),
      name: 'Violín - Grupo 5',
      organizationStatus: 'active',
      organizationVersion: 1,
    });

    const result = await (service as any).reconstructMissingGroup(
      manager,
      actor,
      issue(),
      'Regularización histórica autorizada',
      uuid('99')
    );

    expect(
      organization.createTeachingAssignmentInTransaction
    ).toHaveBeenCalledWith(
      manager,
      actor,
      expect.objectContaining({
        classGroupIds: [uuid('15')],
        validFrom: '2025-07-01',
        validTo: '2026-06-30',
      }),
      uuid('99'),
      { suppressNotifications: true }
    );
    expect(organization.createGroupInTransaction).toHaveBeenCalledWith(
      manager,
      actor,
      expect.objectContaining({
        name: 'Violín - Grupo 5',
        weeklyHours: 1,
        baseClassGroupIds: [uuid('15')],
      }),
      uuid('99'),
      { suppressNotifications: true }
    );
    expect(result.group.name).toBe('Violín - Grupo 5');
  });

  it('admite un grupo finalizado como candidato solo mediante la condición histórica explícita', async () => {
    manager.query.mockResolvedValueOnce([
      {
        id: uuid('40'),
        name: 'Violín - Grupo 5',
        organizationStatus: 'finalized',
        organizationVersion: 4,
        validFrom: new Date('2025-06-30T22:00:00.000Z'),
        validTo: new Date('2026-06-29T22:00:00.000Z'),
        teacherId: uuid('13'),
        teacherName: 'Docente de Violín',
        subjectId: uuid('14'),
        subjectName: 'Violín - Grupo 5',
        courseName: '1º ESO',
        classGroupId: uuid('15'),
        classGroupName: 'Grupo 5',
        academicYearId: uuid('16'),
      },
    ]);

    const groups = await (service as any).loadCompatibleGroups(
      issue(),
      manager
    );

    const sql = manager.query.mock.calls[0][0] as string;
    expect(sql).toContain(`assignment."organizationStatus" = 'finalized'`);
    expect(sql).toContain(`year."endDate" < $5::date`);
    expect(groups[0]).toMatchObject({
      id: uuid('40'),
      organizationStatus: 'finalized',
      validFrom: '2025-07-01',
      validTo: '2026-06-30',
    });
  });

  it('resuelve todo el tuple en una transacción idempotente y notifica únicamente al administrador', async () => {
    const second = issue({
      id: uuid('20'),
      sourceRecordId: uuid('21'),
      studentId: uuid('22'),
      details: {
        studentId: uuid('22'),
        teacherId: uuid('13'),
        subjectId: uuid('14'),
        classGroupId: uuid('15'),
        academicYearId: uuid('16'),
        candidateCount: 0,
      },
    });
    const previewHash = 'a'.repeat(64);
    commands.beginIdempotent.mockResolvedValue({ id: uuid('50') });
    (service as any).loadIssue = jest.fn().mockResolvedValue(issue());
    (service as any).buildPreview = jest.fn().mockResolvedValue({
      previewHash,
      canConfirm: true,
      targetGroup: null,
      effectiveTo: '2026-07-01',
      historicalResolution: true,
      equivalentIssues: [{ id: uuid('10') }, { id: uuid('20') }],
    });
    (service as any).loadEquivalentIssues = jest
      .fn()
      .mockResolvedValue([issue(), second]);
    (service as any).reconstructMissingGroup = jest.fn().mockResolvedValue({
      teachingAssignmentId: uuid('30'),
      group: { id: uuid('31') },
    });
    (service as any).createHistoricalMembership = jest
      .fn()
      .mockResolvedValueOnce({ id: uuid('60') })
      .mockResolvedValueOnce({ id: uuid('61') });
    (service as any).finalizeReconstructedHistoricalContext = jest
      .fn()
      .mockResolvedValue(undefined);
    manager.query.mockResolvedValue([[{ organizationVersion: 3 }], 1]);

    const result = await service.resolve(
      actor,
      uuid('10'),
      {
        action: MembershipMigrationResolutionAction.RECONSTRUCT_MISSING_GROUP,
        effectiveFrom: '2025-07-01',
        reason: 'Regularización histórica autorizada',
        previewHash,
      },
      'migration-idempotency-key'
    );

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect((service as any).createHistoricalMembership).toHaveBeenCalledTimes(
      2
    );
    expect(commands.enqueue).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        aggregateType: 'group',
        aggregateId: uuid('31'),
        eventType: 'academic.membership_migration.resolved',
        payload: expect.objectContaining({
          recipientUserIds: [actor.id],
          update: expect.objectContaining({
            entityType: 'membership',
            entityId: uuid('31'),
            version: 3,
          }),
        }),
      })
    );
    expect(commands.completeIdempotent).toHaveBeenCalled();
    expect(result).toMatchObject({
      status: 'resolved',
      issueIds: [uuid('10'), uuid('20')],
      membershipIds: [uuid('60'), uuid('61')],
      reconstructed: true,
      targetVersion: 3,
    });
  });

  it('no proyecta una pertenencia histórica finalizada como alumnado activo', async () => {
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('INSERT INTO subject_group_memberships')) {
        return [{ id: uuid('60'), version: 1 }];
      }
      if (sql.includes('UPDATE academic_membership_migration_issues')) {
        return [[{ id: uuid('10') }], 1];
      }
      return [];
    });

    await (service as any).createHistoricalMembership(
      manager,
      actor,
      issue(),
      uuid('31'),
      '2025-07-01',
      '2026-07-01',
      'Regularización histórica autorizada',
      uuid('99')
    );

    expect(
      manager.query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO subject_assignment_students')
      )
    ).toBe(false);
  });

  it('mantiene la proyección activa cuando la pertenencia legacy sigue vigente', async () => {
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('INSERT INTO subject_group_memberships')) {
        return [{ id: uuid('60'), version: 1 }];
      }
      if (sql.includes('UPDATE academic_membership_migration_issues')) {
        return [[{ id: uuid('10') }], 1];
      }
      return [];
    });

    await (service as any).createHistoricalMembership(
      manager,
      actor,
      issue(),
      uuid('31'),
      '2025-07-01',
      null,
      'Regularización vigente autorizada',
      uuid('99')
    );

    expect(
      manager.query.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO subject_assignment_students')
      )
    ).toBe(true);
  });

  it('desempaqueta la mutación real al descartar y conserva la auditoría', async () => {
    manager.query.mockResolvedValue([[{ id: uuid('10') }], 1]);

    await expect(
      (service as any).ignoreIssue(
        manager,
        actor,
        issue(),
        'Incidencia revisada y descartada administrativamente',
        uuid('99')
      )
    ).resolves.toMatchObject({
      status: 'ignored_with_reason',
      issueIds: [uuid('10')],
    });
    expect(commands.appendAudit).toHaveBeenCalledTimes(1);
    expect(commands.enqueue).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        aggregateType: 'membership',
        aggregateId: uuid('11'),
        eventType: 'academic.membership_migration.ignored',
        payload: expect.objectContaining({
          recipientUserIds: [actor.id],
          update: expect.objectContaining({
            entityType: 'membership',
            entityId: uuid('11'),
            action: 'migration_ignored',
            version: 1,
          }),
        }),
      })
    );
  });

  it('no audita ni confirma si otra operación dejó la mutación sin filas', async () => {
    manager.query.mockResolvedValue([[], 0]);

    await expect(
      (service as any).ignoreIssue(
        manager,
        actor,
        issue(),
        'Incidencia revisada y descartada administrativamente',
        uuid('99')
      )
    ).rejects.toBeInstanceOf(ConflictException);
    expect(commands.appendAudit).not.toHaveBeenCalled();
    expect(commands.enqueue).not.toHaveBeenCalled();
  });

  it('audita de forma específica la asignación reconstruida al finalizar el histórico', async () => {
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('UPDATE subject_group_teachers')) {
        return [
          [
            {
              teacherId: uuid('13'),
              status: 'ended',
              effectiveTo: '2026-07-01',
            },
          ],
          1,
        ];
      }
      if (sql.includes('UPDATE subject_assignments')) {
        return [
          [
            {
              id: uuid('31'),
              organizationStatus: 'finalized',
              organizationVersion: 2,
            },
          ],
          1,
        ];
      }
      if (sql.includes('UPDATE teaching_assignments')) {
        return [[{ id: uuid('30'), status: 'ended', version: 2 }], 1];
      }
      return [];
    });

    await (service as any).finalizeReconstructedHistoricalContext(
      manager,
      actor,
      uuid('31'),
      uuid('30'),
      issue(),
      '2026-07-01',
      'Regularización histórica autorizada',
      uuid('99')
    );

    expect(commands.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        entityType: 'teaching_assignment',
        entityId: uuid('30'),
        action: 'legacy_assignment_rebuilt_ended',
        correlationId: uuid('99'),
        subjectAssignmentId: uuid('31'),
        newValue: expect.objectContaining({ status: 'ended', version: 2 }),
      })
    );
    expect(commands.appendAudit).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        entityType: 'subject_assignment',
        entityId: uuid('31'),
        correlationId: uuid('99'),
      })
    );
  });

  it('agrupa incidencias equivalentes también por carga semanal', async () => {
    manager.query.mockResolvedValue([]);

    await (service as any).loadEquivalentIssues(issue(), manager);

    const [sql, params] = manager.query.mock.calls[0];
    expect(sql).toContain(
      'source_row."weeklyHours" IS NOT DISTINCT FROM $5::int'
    );
    expect(params).toEqual([uuid('16'), uuid('14'), uuid('13'), uuid('15'), 1]);
  });
});
