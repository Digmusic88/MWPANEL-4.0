import { UserRole } from '../../users/entities/user.entity';
import { TeachingAssignmentStatus } from '../academic-organization.types';
import { AcademicOrganizationService } from './academic-organization.service';

const uuid = (suffix: string) =>
  `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;

describe('AcademicOrganizationService migration support', () => {
  const manager = { query: jest.fn() };
  const dataSource = { manager, query: jest.fn() };
  const commands = {
    lockResources: jest.fn(),
    appendAudit: jest.fn(),
    enqueue: jest.fn(),
    newCorrelationId: jest.fn(() => uuid('90')),
  };
  const schedules = {};
  const familyAccess = {};
  const actor = { id: uuid('1'), role: UserRole.ADMIN };
  let service: AcademicOrganizationService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AcademicOrganizationService(
      dataSource as any,
      commands as any,
      schedules as any,
      familyAccess as any
    );
  });

  it('filtra el contador de incidencias por el curso académico de la pantalla', async () => {
    const yearId = uuid('2');
    dataSource.query.mockImplementation(async (sql: string) => {
      if (sql.includes('count(DISTINCT sa.id)')) {
        return [{ groups: 0, activeMemberships: 0, sessions: 0 }];
      }
      return [{ count: 0 }];
    });

    await service.getSummary(actor, { academicYearId: yearId });

    const issueCall = dataSource.query.mock.calls.find(([sql]) =>
      String(sql).includes('academic_membership_migration_issues issue')
    );
    expect(issueCall).toBeDefined();
    expect(issueCall![0]).toContain('source_row."academicYearId" = $1');
    expect(issueCall![1]).toEqual([yearId]);
  });

  it('permite que una reparación interna audite altas sin notificar una falsa clase nueva al profesor', async () => {
    const yearId = uuid('2');
    const subjectId = uuid('3');
    const teacherId = uuid('4');
    const baseGroupId = uuid('5');
    const authorizationId = uuid('6');
    const groupId = uuid('7');
    (service as any).validateTeachingAssignmentReferences = jest
      .fn()
      .mockResolvedValue({ teacherUserId: uuid('8') });
    (service as any).assertNoEquivalentTeachingAssignment = jest
      .fn()
      .mockResolvedValue(undefined);
    (service as any).insertLinks = jest.fn().mockResolvedValue(undefined);
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('INSERT INTO teaching_assignments')) {
        return [
          {
            id: authorizationId,
            version: 1,
            status: 'active',
          },
        ];
      }
      return [];
    });

    await service.createTeachingAssignmentInTransaction(
      manager as any,
      actor,
      {
        academicYearId: yearId,
        subjectId,
        teacherId,
        classGroupIds: [baseGroupId],
        validFrom: '2025-07-01',
        validTo: '2026-06-30',
        status: TeachingAssignmentStatus.ACTIVE,
        canCreateGroups: true,
        canManageMemberships: true,
        canManageSchedule: false,
        reason: 'Regularización histórica autorizada',
      },
      uuid('90'),
      { suppressNotifications: true }
    );
    expect(commands.appendAudit).toHaveBeenCalled();
    expect(commands.enqueue).not.toHaveBeenCalled();

    jest.clearAllMocks();
    (service as any).getTeachingAuthorization = jest.fn().mockResolvedValue({
      id: authorizationId,
      academicYearId: yearId,
      subjectId,
      teacherId,
      teacherUserId: uuid('8'),
      status: TeachingAssignmentStatus.ACTIVE,
      validFrom: new Date('2025-06-30T22:00:00.000Z'),
      validTo: new Date('2026-06-29T22:00:00.000Z'),
      canCreateGroups: true,
    });
    manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes('SELECT "classGroupId"')) {
        return [{ classGroupId: baseGroupId }];
      }
      if (sql.includes('INSERT INTO subject_assignments')) {
        return [
          {
            id: groupId,
            name: 'Violín - Grupo 5',
            academicYearId: yearId,
            subjectId,
            teacherId,
            teachingAssignmentId: authorizationId,
            organizationStatus: 'active',
            organizationVersion: 1,
            validFrom: '2025-07-01',
            validTo: '2026-06-30',
          },
        ];
      }
      return [];
    });

    await service.createGroupInTransaction(
      manager as any,
      actor,
      {
        teachingAssignmentId: authorizationId,
        name: 'Violín - Grupo 5',
        baseClassGroupIds: [baseGroupId],
        weeklyHours: 1,
        validFrom: '2025-07-01',
        validTo: '2026-06-30',
        reason: 'Regularización histórica autorizada',
      },
      uuid('90'),
      { suppressNotifications: true }
    );
    expect(commands.appendAudit).toHaveBeenCalled();
    expect(commands.enqueue).not.toHaveBeenCalled();
  });
});
