import { MigrationInterface, QueryRunner } from 'typeorm';

// New separate table (NOT columns added to `families`) to keep the
// public.families contract with Secretaría intact -- see
// /opt/mw-secretaria/docs/CONTRATO_MWPANEL.md. Mirrors
// 1791790000000-CreateTeacherSettings.ts. Stores the whole
// FamilySettingsPage.tsx settings object (communication/emergencyContact/
// privacy/childPermissions) as jsonb, upserted/merged by familyId.
export class CreateFamilySettings1791800000000 implements MigrationInterface {
  name = 'CreateFamilySettings1791800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS "family_settings" (
      "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
      "familyId" uuid NOT NULL,
      "settings" jsonb NOT NULL DEFAULT '{}',
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
      "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "UQ_family_settings_familyId" UNIQUE ("familyId"),
      CONSTRAINT "PK_family_settings" PRIMARY KEY ("id"),
      CONSTRAINT "FK_family_settings_family" FOREIGN KEY ("familyId")
        REFERENCES "families" ("id") ON DELETE CASCADE
    );`);
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_family_settings_familyId" ON "family_settings" ("familyId");`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "family_settings";`);
  }
}
