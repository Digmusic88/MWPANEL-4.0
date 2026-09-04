import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Secretaría is the authoritative source for biographical student data.
 * Keep both MW Panel representations aligned for linked students, including
 * the meaningful "unknown" (NULL) state.
 */
export class SyncSecretariaStudentBirthDate1793090000000 implements MigrationInterface {
  name = 'SyncSecretariaStudentBirthDate1793090000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE students target
      SET "birthDate" = source.birth_date,
          "updatedAt" = NOW()
      FROM secretaria.students source
      WHERE source.mwpanel_student_id = target.id
        AND target."birthDate" IS DISTINCT FROM source.birth_date
    `);

    await queryRunner.query(`
      UPDATE user_profiles profile
      SET "dateOfBirth" = source.birth_date,
          "updatedAt" = NOW()
      FROM secretaria.students source
      INNER JOIN students student ON student.id = source.mwpanel_student_id
      WHERE profile."userId" = student."userId"
        AND profile."dateOfBirth" IS DISTINCT FROM source.birth_date
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION public.sync_secretaria_student_birth_date()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $$
      BEGIN
        IF NEW.mwpanel_student_id IS NOT NULL THEN
          UPDATE public.students
          SET "birthDate" = NEW.birth_date,
              "updatedAt" = NOW()
          WHERE id = NEW.mwpanel_student_id
            AND "birthDate" IS DISTINCT FROM NEW.birth_date;

          UPDATE public.user_profiles profile
          SET "dateOfBirth" = NEW.birth_date,
              "updatedAt" = NOW()
          FROM public.students student
          WHERE student.id = NEW.mwpanel_student_id
            AND profile."userId" = student."userId"
            AND profile."dateOfBirth" IS DISTINCT FROM NEW.birth_date;
        END IF;
        RETURN NEW;
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER trg_sync_mwpanel_student_birth_date
      AFTER INSERT OR UPDATE OF birth_date, mwpanel_student_id
      ON secretaria.students
      FOR EACH ROW
      EXECUTE FUNCTION public.sync_secretaria_student_birth_date()
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_sync_mwpanel_student_birth_date
      ON secretaria.students
    `);
    await queryRunner.query('DROP FUNCTION IF EXISTS public.sync_secretaria_student_birth_date()');
  }
}
