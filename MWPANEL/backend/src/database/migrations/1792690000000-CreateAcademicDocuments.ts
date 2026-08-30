import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAcademicDocuments1792690000000 implements MigrationInterface {
  name = 'CreateAcademicDocuments1792690000000';
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "academic_documents_type_enum" AS ENUM ('official_record','academic_history','academic_certificate','final_stage_report','transfer_report','evaluation_minutes')`);
    await queryRunner.query(`CREATE TYPE "academic_documents_status_enum" AS ENUM ('draft','pending_signatures','final','delivered','revoked')`);
    await queryRunner.query(`CREATE TABLE "academic_documents" (
      "id" uuid NOT NULL DEFAULT uuid_generate_v4(), "type" "academic_documents_type_enum" NOT NULL,
      "status" "academic_documents_status_enum" NOT NULL DEFAULT 'draft', "studentId" uuid NOT NULL,
      "academicRecordId" uuid, "academicYearId" uuid, "schemaVersion" varchar(30) NOT NULL,
      "templateVersion" varchar(50) NOT NULL, "curricularRegulation" varchar(255), "snapshot" jsonb NOT NULL,
      "snapshotHash" varchar(64) NOT NULL, "signatures" jsonb NOT NULL DEFAULT '[]'::jsonb, "pdfFileName" varchar(255),
      "finalizedAt" timestamp, "finalizedByUserId" uuid, "deliveredAt" timestamp, "deliveredByUserId" uuid,
      "deliveredTo" varchar(255), "deliveryAcknowledgement" text, "revocationReason" text,
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "PK_academic_documents" PRIMARY KEY ("id"),
      CONSTRAINT "FK_academic_documents_record" FOREIGN KEY ("academicRecordId") REFERENCES "academic_records"("id") ON DELETE SET NULL,
      CONSTRAINT "FK_academic_documents_student" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT
    )`);
    await queryRunner.query(`CREATE INDEX "IDX_academic_documents_student" ON "academic_documents" ("studentId", "createdAt")`);
    await queryRunner.query(`CREATE TABLE "official_grade_projection_rules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "academicYearId" uuid, "stagePattern" varchar(100) NOT NULL, "scaleType" varchar(30) NOT NULL, "bands" jsonb NOT NULL, "version" varchar(50) NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now(), CONSTRAINT "PK_official_grade_projection_rules" PRIMARY KEY ("id"), CONSTRAINT "FK_projection_rule_year" FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE CASCADE, CONSTRAINT "CHK_projection_scale" CHECK ("scaleType" IN ('qualitative','numeric_0_10')))`);
    await queryRunner.query(`CREATE OR REPLACE FUNCTION prevent_final_academic_document_mutation() RETURNS trigger AS $$ BEGIN IF OLD.status IN ('final','delivered','revoked') AND (NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW."snapshotHash" IS DISTINCT FROM OLD."snapshotHash" OR NEW.signatures IS DISTINCT FROM OLD.signatures) THEN RAISE EXCEPTION 'Final academic document content is immutable'; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql`);
    await queryRunner.query(`CREATE TRIGGER "TR_academic_documents_immutable" BEFORE UPDATE ON "academic_documents" FOR EACH ROW EXECUTE FUNCTION prevent_final_academic_document_mutation()`);
  }
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS "TR_academic_documents_immutable" ON "academic_documents"`); await queryRunner.query(`DROP FUNCTION IF EXISTS prevent_final_academic_document_mutation`); await queryRunner.query(`DROP TABLE "official_grade_projection_rules"`); await queryRunner.query(`DROP TABLE "academic_documents"`); await queryRunner.query(`DROP TYPE "academic_documents_status_enum"`); await queryRunner.query(`DROP TYPE "academic_documents_type_enum"`);
  }
}
