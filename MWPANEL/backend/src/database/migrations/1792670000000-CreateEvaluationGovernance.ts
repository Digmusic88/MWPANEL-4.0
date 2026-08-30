import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEvaluationGovernance1792670000000 implements MigrationInterface {
  name = 'CreateEvaluationGovernance1792670000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS "workflowState" varchar(20) NOT NULL DEFAULT 'draft'`);
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS "closedAt" timestamp`);
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS "closedByUserId" uuid`);
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS "reopenedAt" timestamp`);
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS "reopenedByUserId" uuid`);
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS "reopenReason" text`);
    await queryRunner.query(`ALTER TABLE evaluation_periods DROP CONSTRAINT IF EXISTS chk_evaluation_period_workflow_state`);
    await queryRunner.query(`ALTER TABLE evaluation_periods ADD CONSTRAINT chk_evaluation_period_workflow_state CHECK ("workflowState" IN ('draft','review','published','closed'))`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS academic_audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
        "entityType" varchar(80) NOT NULL,
        "entityId" varchar(120) NOT NULL,
        action varchar(40) NOT NULL,
        "actorUserId" uuid,
        "academicYearId" uuid,
        "evaluationPeriodId" uuid,
        reason text NOT NULL,
        "previousValue" jsonb,
        "newValue" jsonb,
        "previousHash" varchar(64),
        hash varchar(64) NOT NULL,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT fk_academic_audit_actor FOREIGN KEY ("actorUserId") REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT fk_academic_audit_year FOREIGN KEY ("academicYearId") REFERENCES academic_years(id) ON DELETE SET NULL,
        CONSTRAINT fk_academic_audit_period FOREIGN KEY ("evaluationPeriodId") REFERENCES evaluation_periods(id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_academic_audit_entity ON academic_audit_logs ("entityType", "entityId", "createdAt")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_academic_audit_year ON academic_audit_logs ("academicYearId", "createdAt")`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_academic_audit_mutation() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'academic_audit_logs is append-only';
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_academic_audit_immutable ON academic_audit_logs`);
    await queryRunner.query(`
      CREATE TRIGGER trg_academic_audit_immutable
      BEFORE UPDATE OR DELETE ON academic_audit_logs
      FOR EACH ROW EXECUTE FUNCTION prevent_academic_audit_mutation()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS trg_academic_audit_immutable ON academic_audit_logs`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS prevent_academic_audit_mutation()`);
    await queryRunner.query(`DROP TABLE IF EXISTS academic_audit_logs`);
    await queryRunner.query(`ALTER TABLE evaluation_periods DROP CONSTRAINT IF EXISTS chk_evaluation_period_workflow_state`);
    for (const column of ['reopenReason', 'reopenedByUserId', 'reopenedAt', 'closedByUserId', 'closedAt', 'workflowState']) {
      await queryRunner.query(`ALTER TABLE evaluation_periods DROP COLUMN IF EXISTS "${column}"`);
    }
  }
}
