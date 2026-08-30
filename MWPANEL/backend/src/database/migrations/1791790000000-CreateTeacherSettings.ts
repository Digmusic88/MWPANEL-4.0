import { MigrationInterface, QueryRunner } from 'typeorm';

// New separate table (NOT a column added to `teachers`) to keep the
// public.teachers contract with Secretaría intact -- see
// /opt/mw-secretaria/docs/CONTRATO_MWPANEL.md. Stores the whole
// TeacherSettingsPage.tsx settings object (notifications/calendar/
// officeHours/evaluation) as jsonb, upserted/merged by teacherId.
export class CreateTeacherSettings1791790000000 implements MigrationInterface {
  name = 'CreateTeacherSettings1791790000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS "teacher_settings" (
      "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
      "teacherId" uuid NOT NULL,
      "settings" jsonb NOT NULL DEFAULT '{}',
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "UQ_teacher_settings_teacherId" UNIQUE ("teacherId"),
      CONSTRAINT "PK_teacher_settings" PRIMARY KEY ("id"),
      CONSTRAINT "FK_teacher_settings_teacher" FOREIGN KEY ("teacherId")
        REFERENCES "teachers" ("id") ON DELETE CASCADE
    );`);
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_teacher_settings_teacherId" ON "teacher_settings" ("teacherId");`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "teacher_settings";`);
  }
}
