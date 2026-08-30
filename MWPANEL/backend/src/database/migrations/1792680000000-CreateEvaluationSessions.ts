import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEvaluationSessions1792680000000 implements MigrationInterface {
  name = 'CreateEvaluationSessions1792680000000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS evaluation_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "evaluationPeriodId" uuid NOT NULL REFERENCES evaluation_periods(id) ON DELETE RESTRICT,
        "academicYearId" uuid NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
        "classGroupId" uuid NOT NULL REFERENCES class_groups(id) ON DELETE RESTRICT,
        title varchar(200) NOT NULL,
        "scheduledAt" timestamp,
        status varchar(30) NOT NULL DEFAULT 'draft',
        attendees jsonb NOT NULL DEFAULT '[]'::jsonb,
        agreements jsonb NOT NULL DEFAULT '[]'::jsonb,
        decisions jsonb NOT NULL DEFAULT '[]'::jsonb,
        signatures jsonb NOT NULL DEFAULT '[]'::jsonb,
        contributions jsonb NOT NULL DEFAULT '[]'::jsonb,
        minutes text,
        "minutesHash" varchar(64),
        "directorApprovedByUserId" uuid REFERENCES users(id) ON DELETE SET NULL,
        "directorApprovedAt" timestamp,
        "closedAt" timestamp,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT chk_evaluation_session_status CHECK (status IN ('draft','convened','in_progress','pending_signatures','closed')),
        CONSTRAINT uq_evaluation_session_period_group UNIQUE ("evaluationPeriodId", "classGroupId")
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_evaluation_sessions_year ON evaluation_sessions ("academicYearId")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_evaluation_sessions_status ON evaluation_sessions (status)`);
  }
  async down(queryRunner: QueryRunner): Promise<void> { await queryRunner.query(`DROP TABLE IF EXISTS evaluation_sessions`); }
}
