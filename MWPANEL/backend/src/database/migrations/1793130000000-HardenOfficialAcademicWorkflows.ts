import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Refuerza en PostgreSQL las garantías que no deben depender únicamente de la
 * interfaz: actas cerradas inmutables, contenido congelado durante la firma,
 * documentos emitidos inmutables y cierre formal de procedimientos.
 */
export class HardenOfficialAcademicWorkflows1793130000000
  implements MigrationInterface
{
  name = 'HardenOfficialAcademicWorkflows1793130000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE academic_years
        ADD COLUMN IF NOT EXISTS "closedAt" timestamptz,
        ADD COLUMN IF NOT EXISTS "closedByUserId" uuid REFERENCES users(id) ON DELETE RESTRICT,
        ADD COLUMN IF NOT EXISTS "closureReason" text
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_closed_academic_year()
      RETURNS trigger AS $$
      BEGIN
        IF TG_OP = 'DELETE' AND OLD."closedAt" IS NOT NULL THEN
          RAISE EXCEPTION 'Closed academic years cannot be deleted';
        END IF;
        IF TG_OP = 'UPDATE' AND OLD."closedAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
          RAISE EXCEPTION 'Closed academic years are immutable';
        END IF;
        IF TG_OP = 'UPDATE' AND NEW."closedAt" IS NOT NULL AND (
          NEW."isArchived" IS NOT TRUE OR NEW."isCurrent" IS TRUE OR
          NEW."closedByUserId" IS NULL OR NULLIF(btrim(NEW."closureReason"), '') IS NULL
        ) THEN
          RAISE EXCEPTION 'Closed academic years require archive state, responsible user and reason';
        END IF;
        RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_academic_years_closed" ON academic_years`);
    await queryRunner.query(`
      CREATE TRIGGER "TR_academic_years_closed"
      BEFORE UPDATE OR DELETE ON academic_years
      FOR EACH ROW EXECUTE FUNCTION protect_closed_academic_year()
    `);

    await queryRunner.query(`
      ALTER TABLE evaluation_sessions
        ADD COLUMN IF NOT EXISTS "closureReason" text
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_evaluation_session_record()
      RETURNS trigger AS $$
      BEGIN
        IF OLD.status = 'closed' AND NEW IS DISTINCT FROM OLD THEN
          RAISE EXCEPTION 'Closed evaluation minutes are immutable';
        END IF;
        IF OLD.status = 'pending_signatures' AND (
          NEW.title IS DISTINCT FROM OLD.title OR
          NEW."evaluationPeriodId" IS DISTINCT FROM OLD."evaluationPeriodId" OR
          NEW."academicYearId" IS DISTINCT FROM OLD."academicYearId" OR
          NEW."classGroupId" IS DISTINCT FROM OLD."classGroupId" OR
          NEW.attendees IS DISTINCT FROM OLD.attendees OR
          NEW.agreements IS DISTINCT FROM OLD.agreements OR
          NEW.decisions IS DISTINCT FROM OLD.decisions OR
          NEW.contributions IS DISTINCT FROM OLD.contributions OR
          NEW.minutes IS DISTINCT FROM OLD.minutes OR
          NEW."minutesHash" IS DISTINCT FROM OLD."minutesHash"
        ) THEN
          RAISE EXCEPTION 'Evaluation minutes content is frozen during signature';
        END IF;
        IF NEW.status = 'closed' AND (
          NEW."closedAt" IS NULL OR
          NEW."directorApprovedByUserId" IS NULL OR
          NEW."directorApprovedAt" IS NULL OR
          NULLIF(btrim(NEW."closureReason"), '') IS NULL
        ) THEN
          RAISE EXCEPTION 'Closed evaluation minutes require director approval and closure reason';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_evaluation_sessions_protected" ON evaluation_sessions`);
    await queryRunner.query(`
      CREATE TRIGGER "TR_evaluation_sessions_protected"
      BEFORE UPDATE ON evaluation_sessions
      FOR EACH ROW EXECUTE FUNCTION protect_evaluation_session_record()
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_final_academic_document_mutation()
      RETURNS trigger AS $$
      BEGIN
        IF OLD.status IN ('final','delivered','revoked') AND (
          NEW.type IS DISTINCT FROM OLD.type OR
          NEW."studentId" IS DISTINCT FROM OLD."studentId" OR
          NEW."academicRecordId" IS DISTINCT FROM OLD."academicRecordId" OR
          NEW."academicYearId" IS DISTINCT FROM OLD."academicYearId" OR
          NEW."schemaVersion" IS DISTINCT FROM OLD."schemaVersion" OR
          NEW."templateVersion" IS DISTINCT FROM OLD."templateVersion" OR
          NEW."curricularRegulation" IS DISTINCT FROM OLD."curricularRegulation" OR
          NEW.snapshot IS DISTINCT FROM OLD.snapshot OR
          NEW."snapshotHash" IS DISTINCT FROM OLD."snapshotHash" OR
          NEW.signatures IS DISTINCT FROM OLD.signatures OR
          NEW."pdfFileName" IS DISTINCT FROM OLD."pdfFileName" OR
          NEW."finalizedAt" IS DISTINCT FROM OLD."finalizedAt" OR
          NEW."finalizedByUserId" IS DISTINCT FROM OLD."finalizedByUserId"
        ) THEN
          RAISE EXCEPTION 'Final academic document content is immutable';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    await queryRunner.query(`
      ALTER TABLE academic_procedures
        ADD COLUMN IF NOT EXISTS "closedAt" timestamp,
        ADD COLUMN IF NOT EXISTS "closedByUserId" uuid REFERENCES users(id) ON DELETE RESTRICT,
        ADD COLUMN IF NOT EXISTS "closureReason" text
    `);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION protect_closed_academic_procedure()
      RETURNS trigger AS $$
      BEGIN
        IF OLD.status = 'closed' AND NEW IS DISTINCT FROM OLD THEN
          RAISE EXCEPTION 'Closed academic procedure is immutable';
        END IF;
        IF NEW.status = 'closed' AND (
          NEW."closedAt" IS NULL OR NEW."closedByUserId" IS NULL OR
          NULLIF(btrim(NEW."closureReason"), '') IS NULL
        ) THEN
          RAISE EXCEPTION 'Closed academic procedure requires closure metadata';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_academic_procedures_closed" ON academic_procedures`);
    await queryRunner.query(`
      CREATE TRIGGER "TR_academic_procedures_closed"
      BEFORE UPDATE ON academic_procedures
      FOR EACH ROW EXECUTE FUNCTION protect_closed_academic_procedure()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_academic_years_closed" ON academic_years`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS protect_closed_academic_year`);
    await queryRunner.query(`
      ALTER TABLE academic_years
        DROP COLUMN IF EXISTS "closureReason",
        DROP COLUMN IF EXISTS "closedByUserId",
        DROP COLUMN IF EXISTS "closedAt"
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_academic_procedures_closed" ON academic_procedures`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS protect_closed_academic_procedure`);
    await queryRunner.query(`
      ALTER TABLE academic_procedures
        DROP COLUMN IF EXISTS "closureReason",
        DROP COLUMN IF EXISTS "closedByUserId",
        DROP COLUMN IF EXISTS "closedAt"
    `);
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_evaluation_sessions_protected" ON evaluation_sessions`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS protect_evaluation_session_record`);
    await queryRunner.query(`ALTER TABLE evaluation_sessions DROP COLUMN IF EXISTS "closureReason"`);
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_final_academic_document_mutation()
      RETURNS trigger AS $$
      BEGIN
        IF OLD.status IN ('final','delivered','revoked') AND (
          NEW.snapshot IS DISTINCT FROM OLD.snapshot OR
          NEW."snapshotHash" IS DISTINCT FROM OLD."snapshotHash" OR
          NEW.signatures IS DISTINCT FROM OLD.signatures
        ) THEN
          RAISE EXCEPTION 'Final academic document content is immutable';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
  }
}
