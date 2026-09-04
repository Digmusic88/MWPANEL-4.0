import { DataSource, EntityManager } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { AcademicCommandSupportService } from './academic-command-support.service';
import { AcademicBulkMembershipService } from './academic-bulk-membership.service';
import { AcademicScheduleQueryService } from './academic-schedule-query.service';

const postgresUrl = process.env.ACADEMIC_BULK_POSTGRES_TEST_URL;
const postgresTestRequested = process.env.ACADEMIC_BULK_POSTGRES_TEST === '1';
const safeTestDatabase = postgresUrl
  ? /(?:^|[_-])test(?:$|[_-])/i.test(
      decodeURIComponent(new URL(postgresUrl).pathname.replace(/^\//, ''))
    )
  : false;

if (postgresTestRequested && (!postgresUrl || !safeTestDatabase)) {
  throw new Error(
    'ACADEMIC_BULK_POSTGRES_TEST_URL debe apuntar a una base de datos cuyo nombre incluya "test"'
  );
}

const describePostgres =
  postgresTestRequested && postgresUrl && safeTestDatabase
    ? describe
    : describe.skip;

describePostgres('AcademicBulkMembershipService con PostgreSQL real', () => {
  const ACADEMIC_YEAR_ID = '00000000-0000-4000-8000-000000000001';
  const TARGET_GROUP_ID = '00000000-0000-4000-8000-000000000100';
  const TEACHER_ID = '00000000-0000-4000-8000-000000000101';
  const TEACHER_USER_ID = '00000000-0000-4000-8000-000000000102';
  const STUDENT_1_ID = '00000000-0000-4000-8000-000000000201';
  const STUDENT_2_ID = '00000000-0000-4000-8000-000000000202';
  const STUDENT_1_USER_ID = '00000000-0000-4000-8000-000000000211';
  const STUDENT_2_USER_ID = '00000000-0000-4000-8000-000000000212';
  const ADMIN_USER_ID = '00000000-0000-4000-8000-000000000901';
  const SESSION_ID = '00000000-0000-4000-8000-000000000301';
  const CLASSROOM_ID = '00000000-0000-4000-8000-000000000302';

  let dataSource: DataSource;

  const actor = { id: ADMIN_USER_ID, role: UserRole.ADMIN };

  const previewFor = (studentId: string) => ({
    previewHash: `unused-individual-${studentId}`,
    targetGroup: {
      id: TARGET_GROUP_ID,
      name: 'Grupo de prueba PostgreSQL',
      version: 4,
      academicYearId: ACADEMIC_YEAR_ID,
    },
    student: { id: studentId, displayName: studentId },
    alreadyMember: false,
    conflicts: [],
    sourceGroupIds: [],
    sourceGroups: [],
    requiresApproval: false,
    directTransferAllowed: true,
    targetHistoryOverlaps: [],
    affected: { groups: 1, teachers: 1, students: 1, families: 0 },
  });

  const createService = () => {
    const transfers = {
      preview: jest.fn(
        async (_actor: unknown, _groupId: string, dto: { studentId: string }) =>
          previewFor(dto.studentId)
      ),
    } as any;
    return new AcademicBulkMembershipService(
      dataSource,
      transfers,
      new AcademicCommandSupportService()
    );
  };

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      url: postgresUrl,
      entities: [],
      synchronize: false,
      logging: false,
    });
    await dataSource.initialize();
    await dataSource.query(`
      DROP TABLE IF EXISTS academic_audit_contexts, academic_audit_logs,
        academic_outbox_events, academic_command_idempotency,
        subject_assignment_students, subject_group_memberships,
        schedule_session_exceptions, schedule_sessions, time_slots,
        academic_calendar, subject_group_teachers, family_students, families,
        students, subject_assignments, teachers, academic_years CASCADE;

      CREATE TABLE academic_years (
        id uuid PRIMARY KEY,
        "startDate" date NOT NULL,
        "endDate" date NOT NULL
      );
      CREATE TABLE teachers (
        id uuid PRIMARY KEY,
        "userId" uuid
      );
      CREATE TABLE subject_assignments (
        id uuid PRIMARY KEY,
        "teacherId" uuid,
        "academicYearId" uuid NOT NULL,
        "validFrom" date,
        "validTo" date,
        "organizationVersion" integer NOT NULL DEFAULT 1,
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE students (
        id uuid PRIMARY KEY,
        "userId" uuid
      );
      CREATE TABLE families (
        id uuid PRIMARY KEY,
        "primaryContactId" uuid,
        "secondaryContactId" uuid
      );
      CREATE TABLE family_students (
        "familyId" uuid NOT NULL,
        "studentId" uuid NOT NULL
      );
      CREATE TABLE subject_group_teachers (
        "subjectAssignmentId" uuid NOT NULL,
        "teacherId" uuid NOT NULL,
        role text NOT NULL DEFAULT 'primary',
        status text NOT NULL DEFAULT 'active',
        "effectiveFrom" date NOT NULL,
        "effectiveTo" date
      );
      CREATE TABLE subject_group_memberships (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "studentId" uuid NOT NULL,
        "subjectAssignmentId" uuid NOT NULL,
        "academicYearId" uuid NOT NULL,
        "effectiveFrom" date NOT NULL,
        "effectiveTo" date,
        status text NOT NULL DEFAULT 'active',
        reason text NOT NULL,
        source text NOT NULL,
        "changedByUserId" uuid,
        "changedByRole" text,
        "sourceSubjectAssignmentId" uuid,
        "destinationSubjectAssignmentId" uuid,
        "transferId" uuid,
        version integer NOT NULL DEFAULT 1,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX membership_current_unique
        ON subject_group_memberships ("studentId", "subjectAssignmentId")
        WHERE status = 'active' AND "effectiveTo" IS NULL;
      CREATE TABLE subject_assignment_students (
        "subjectAssignmentId" uuid NOT NULL,
        "studentId" uuid NOT NULL,
        PRIMARY KEY ("subjectAssignmentId", "studentId")
      );
      CREATE TABLE academic_command_idempotency (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "actorUserId" uuid NOT NULL,
        command text NOT NULL,
        "idempotencyKey" text NOT NULL,
        "requestHash" text NOT NULL,
        status text NOT NULL DEFAULT 'processing',
        response jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "completedAt" timestamptz,
        UNIQUE ("actorUserId", command, "idempotencyKey")
      );
      CREATE TABLE academic_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sequence bigserial UNIQUE,
        "entityType" text NOT NULL,
        "entityId" uuid NOT NULL,
        action text NOT NULL,
        "actorUserId" uuid,
        "academicYearId" uuid,
        "evaluationPeriodId" uuid,
        reason text NOT NULL,
        "previousValue" jsonb,
        "newValue" jsonb,
        "previousHash" text,
        hash text NOT NULL,
        "createdAt" timestamptz NOT NULL
      );
      CREATE TABLE academic_audit_contexts (
        "auditLogId" uuid PRIMARY KEY,
        "actorRole" text,
        "effectiveAt" date,
        "correlationId" uuid NOT NULL,
        result text NOT NULL,
        origin text NOT NULL,
        "studentId" uuid,
        "subjectAssignmentId" uuid,
        metadata jsonb,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE academic_outbox_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "aggregateType" text NOT NULL,
        "aggregateId" uuid NOT NULL,
        "eventType" text NOT NULL,
        payload jsonb NOT NULL,
        "dedupeKey" text NOT NULL UNIQUE
      );
      CREATE TABLE time_slots (
        id uuid PRIMARY KEY,
        "startTime" time,
        "endTime" time
      );
      CREATE TABLE schedule_sessions (
        id uuid PRIMARY KEY,
        "subjectAssignmentId" uuid NOT NULL,
        "academicYearId" uuid NOT NULL,
        "classroomId" uuid,
        "timeSlotId" uuid,
        "dayOfWeek" integer NOT NULL,
        "startDate" date NOT NULL,
        "endDate" date NOT NULL,
        "recurrenceType" text,
        "recurrenceAnchorDate" date,
        "occurrenceDate" date,
        "weekParity" text,
        "startTime" time,
        "endTime" time,
        timezone text,
        "isActive" boolean NOT NULL DEFAULT true,
        status text NOT NULL DEFAULT 'active'
      );
      CREATE TABLE schedule_session_exceptions (
        "scheduleSessionId" uuid NOT NULL,
        "exceptionDate" date,
        type text,
        "replacementDate" date,
        "replacementClassroomId" uuid,
        "replacementTeacherId" uuid,
        "replacementStartTime" time,
        "replacementEndTime" time,
        "replacementTimeSlotId" uuid,
        status text NOT NULL DEFAULT 'active'
      );
      CREATE TABLE academic_calendar (
        "academicYearId" uuid NOT NULL,
        date date NOT NULL,
        "affectsClasses" boolean NOT NULL,
        "isActive" boolean NOT NULL,
        type text NOT NULL
      );
    `);
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    await dataSource.query(`
      DROP TABLE IF EXISTS academic_audit_contexts, academic_audit_logs,
        academic_outbox_events, academic_command_idempotency,
        subject_assignment_students, subject_group_memberships,
        schedule_session_exceptions, schedule_sessions, time_slots,
        academic_calendar, subject_group_teachers, family_students, families,
        students, subject_assignments, teachers, academic_years CASCADE
    `);
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await dataSource.query(`
      ALTER TABLE subject_group_memberships
        DROP CONSTRAINT IF EXISTS reject_second_student_for_test;
      TRUNCATE academic_audit_contexts, academic_audit_logs,
        academic_outbox_events, academic_command_idempotency,
        subject_assignment_students, subject_group_memberships,
        schedule_session_exceptions, schedule_sessions, time_slots,
        academic_calendar, subject_group_teachers, family_students, families,
        students, subject_assignments, teachers, academic_years
        RESTART IDENTITY CASCADE;
    `);
    await dataSource.query(
      `INSERT INTO academic_years (id, "startDate", "endDate")
       VALUES ($1, '2026-07-01', '2027-06-30')`,
      [ACADEMIC_YEAR_ID]
    );
    await dataSource.query(
      `INSERT INTO teachers (id, "userId") VALUES ($1, $2)`,
      [TEACHER_ID, TEACHER_USER_ID]
    );
    await dataSource.query(
      `INSERT INTO subject_assignments
         (id, "teacherId", "academicYearId", "validFrom", "validTo", "organizationVersion")
       VALUES ($1, $2, $3, '2026-07-01', '2027-06-30', 4)`,
      [TARGET_GROUP_ID, TEACHER_ID, ACADEMIC_YEAR_ID]
    );
    await dataSource.query(
      `INSERT INTO students (id, "userId") VALUES ($1, $2), ($3, $4)`,
      [STUDENT_1_ID, STUDENT_1_USER_ID, STUDENT_2_ID, STUDENT_2_USER_ID]
    );
  });

  async function previewAndConfirm(
    service: AcademicBulkMembershipService,
    idempotencyKey: string
  ) {
    const preview = await service.preview(actor, TARGET_GROUP_ID, {
      studentIds: [STUDENT_1_ID, STUDENT_2_ID],
      effectiveFrom: '2026-09-02',
    });
    return service.confirm(
      actor,
      TARGET_GROUP_ID,
      {
        studentIds: [STUDENT_1_ID, STUDENT_2_ID],
        effectiveFrom: '2026-09-02',
        expectedTargetVersion: 4,
        previewHash: preview.previewHash,
        reason: 'Alta atómica de dos alumnos comprobada en PostgreSQL',
      },
      idempotencyKey
    );
  }

  it('confirma dos alumnos, tipa el motivo para PostgreSQL y reproduce el resultado de forma idempotente', async () => {
    const service = createService();
    const result = await previewAndConfirm(service, 'postgres-two-students');

    expect(result).toMatchObject({
      status: 'completed',
      targetGroupId: TARGET_GROUP_ID,
      targetVersion: 5,
    });
    expect(result.membershipIds).toHaveLength(2);
    expect(result.transferIds).toHaveLength(2);

    const [memberships, projection, audits, outbox, command] =
      await Promise.all([
        dataSource.query(
          `SELECT "studentId" FROM subject_group_memberships ORDER BY "studentId"`
        ),
        dataSource.query(
          `SELECT "studentId" FROM subject_assignment_students ORDER BY "studentId"`
        ),
        dataSource.query(
          `SELECT id FROM academic_audit_logs ORDER BY sequence`
        ),
        dataSource.query(`SELECT id FROM academic_outbox_events`),
        dataSource.query(
          `SELECT status, response FROM academic_command_idempotency`
        ),
      ]);
    expect(memberships.map((row: any) => row.studentId)).toEqual([
      STUDENT_1_ID,
      STUDENT_2_ID,
    ]);
    expect(projection.map((row: any) => row.studentId)).toEqual([
      STUDENT_1_ID,
      STUDENT_2_ID,
    ]);
    expect(audits).toHaveLength(2);
    expect(outbox).toHaveLength(1);
    expect(command).toHaveLength(1);
    expect(command[0].status).toBe('completed');

    const replay = await previewAndConfirm(service, 'postgres-two-students');
    expect(replay).toEqual(result);
    expect(
      await dataSource.query(`SELECT id FROM subject_group_memberships`)
    ).toHaveLength(2);
    expect(
      await dataSource.query(`SELECT id FROM academic_audit_logs`)
    ).toHaveLength(2);
  });

  it('revierte todo, incluida idempotencia y auditoría, si falla el segundo alumno', async () => {
    await dataSource.query(
      `ALTER TABLE subject_group_memberships
       ADD CONSTRAINT reject_second_student_for_test
       CHECK ("studentId" <> '${STUDENT_2_ID}'::uuid)`
    );
    const service = createService();

    await expect(
      previewAndConfirm(service, 'postgres-rollback-second')
    ).rejects.toMatchObject({ driverError: { code: '23514' } });

    for (const table of [
      'subject_group_memberships',
      'subject_assignment_students',
      'academic_audit_logs',
      'academic_audit_contexts',
      'academic_outbox_events',
      'academic_command_idempotency',
    ]) {
      const rows = await dataSource.query(`SELECT 1 FROM ${table}`);
      expect(rows).toHaveLength(0);
    }
    const groups = await dataSource.query(
      `SELECT "organizationVersion" FROM subject_assignments WHERE id = $1`,
      [TARGET_GROUP_ID]
    );
    expect(Number(groups[0].organizationVersion)).toBe(4);
  });

  it('serializa las lecturas del horario cuando el ejecutor usa una sola transacción', async () => {
    await dataSource.query(
      `INSERT INTO schedule_sessions
         (id, "subjectAssignmentId", "academicYearId", "classroomId", "dayOfWeek",
          "startDate", "endDate", "recurrenceType", "recurrenceAnchorDate",
          "startTime", "endTime", timezone)
       VALUES ($1,$2,$3,$4,1,'2026-09-01','2027-06-20','weekly','2026-09-01',
               '09:00','10:00','Europe/Madrid')`,
      [SESSION_ID, TARGET_GROUP_ID, ACADEMIC_YEAR_ID, CLASSROOM_ID]
    );
    const schedules = new AcademicScheduleQueryService(dataSource, {} as any);
    let activeQueries = 0;
    let maximumConcurrentQueries = 0;

    const patterns = await dataSource.transaction(async manager => {
      const query = manager.query.bind(manager);
      const serialExecutor = {
        query: async (sql: string, parameters?: unknown[]) => {
          activeQueries += 1;
          maximumConcurrentQueries = Math.max(
            maximumConcurrentQueries,
            activeQueries
          );
          try {
            await new Promise(resolve => setImmediate(resolve));
            return await query(sql, parameters);
          } finally {
            activeQueries -= 1;
          }
        },
      };
      return schedules.loadPatterns(
        ACADEMIC_YEAR_ID,
        null,
        [TARGET_GROUP_ID],
        serialExecutor as Pick<EntityManager, 'query'>
      );
    });

    expect(patterns).toHaveLength(1);
    expect(maximumConcurrentQueries).toBe(1);
  });
});
