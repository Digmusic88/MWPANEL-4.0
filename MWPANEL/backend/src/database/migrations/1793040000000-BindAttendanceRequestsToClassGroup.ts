import { MigrationInterface, QueryRunner } from 'typeorm';

export class BindAttendanceRequestsToClassGroup1793040000000
  implements MigrationInterface
{
  name = 'BindAttendanceRequestsToClassGroup1793040000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.attendance_requests
      ADD COLUMN IF NOT EXISTS "classGroupId" uuid
    `);

    // Solo se reconstruye cuando la pertenencia al grupo es inequívoca para la
    // fecha solicitada. Los históricos ambiguos permanecen nulos y no conceden
    // autoridad a ningún docente por aproximación de curso o nivel.
    await queryRunner.query(`
      WITH unambiguous_group AS (
        SELECT request.id AS "requestId", min(class_group.id::text)::uuid AS "classGroupId"
          FROM public.attendance_requests request
          JOIN public.class_students membership
            ON membership."studentId" = request."studentId"
          JOIN public.class_groups class_group
            ON class_group.id = membership."classId"
          JOIN public.academic_years academic_year
            ON academic_year.id = class_group."academicYearId"
           AND request.date BETWEEN academic_year."startDate" AND academic_year."endDate"
         WHERE request."classGroupId" IS NULL
         GROUP BY request.id
        HAVING count(DISTINCT class_group.id) = 1
      )
      UPDATE public.attendance_requests request
         SET "classGroupId" = unambiguous_group."classGroupId"
        FROM unambiguous_group
       WHERE request.id = unambiguous_group."requestId"
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_attendance_requests_class_group_status_date"
      ON public.attendance_requests ("classGroupId", status, date)
    `);
    await queryRunner.query(`
      ALTER TABLE public.attendance_requests
      ADD CONSTRAINT "FK_attendance_requests_class_group"
      FOREIGN KEY ("classGroupId") REFERENCES public.class_groups(id)
      ON DELETE SET NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.attendance_requests
      DROP CONSTRAINT IF EXISTS "FK_attendance_requests_class_group"
    `);
    await queryRunner.query(`
      DROP INDEX IF EXISTS public."IDX_attendance_requests_class_group_status_date"
    `);
    await queryRunner.query(`
      ALTER TABLE public.attendance_requests
      DROP COLUMN IF EXISTS "classGroupId"
    `);
  }
}
