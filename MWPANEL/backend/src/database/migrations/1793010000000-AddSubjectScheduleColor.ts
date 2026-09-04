import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSubjectScheduleColor1793010000000
  implements MigrationInterface
{
  name = 'AddSubjectScheduleColor1793010000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.subjects
      ADD COLUMN IF NOT EXISTS color varchar(7)
    `);
    await queryRunner.query(`
      ALTER TABLE public.subjects
      DROP CONSTRAINT IF EXISTS "CHK_subjects_color_hex"
    `);
    await queryRunner.query(`
      ALTER TABLE public.subjects
      ADD CONSTRAINT "CHK_subjects_color_hex"
      CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.subjects
      DROP CONSTRAINT IF EXISTS "CHK_subjects_color_hex"
    `);
    await queryRunner.query(`
      ALTER TABLE public.subjects
      DROP COLUMN IF EXISTS color
    `);
  }
}
