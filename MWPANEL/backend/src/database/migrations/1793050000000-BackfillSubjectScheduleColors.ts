import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Gives every legacy catalogue subject a real, persisted timetable colour.
 * Existing administrator choices are never overwritten. Subjects with the same
 * name keep the same colour across courses, so every schedule remains coherent.
 */
export class BackfillSubjectScheduleColors1793050000000
  implements MigrationInterface
{
  name = 'BackfillSubjectScheduleColors1793050000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.academic_subject_color_backfill_179305 (
        subject_id uuid PRIMARY KEY REFERENCES public.subjects(id) ON DELETE CASCADE,
        applied_color varchar(7) NOT NULL
      )
    `);
    await queryRunner.query(`
      INSERT INTO public.academic_subject_color_backfill_179305
        (subject_id, applied_color)
      SELECT id,
        CASE
          WHEN lower(name) LIKE '%matemát%' OR lower(name) LIKE '%matemat%'
            THEN '#2F6B8A'
          WHEN lower(name) LIKE '%biolog%'
            OR lower(name) LIKE '%conocimiento del medio%'
            OR lower(name) LIKE '%exploración del entorno%'
            OR lower(name) LIKE '%exploracion del entorno%'
            THEN '#55784C'
          WHEN lower(name) LIKE '%física y química%'
            OR lower(name) LIKE '%fisica y quimica%'
            THEN '#397A87'
          WHEN lower(name) LIKE '%geograf%'
            OR lower(name) LIKE '%econom%'
            OR lower(name) LIKE '%emprend%'
            THEN '#B45F3A'
          WHEN lower(name) LIKE '%lengua extranjera%'
            OR lower(name) LIKE '%inglés%'
            OR lower(name) LIKE '%ingles%'
            OR lower(name) LIKE '%francés%'
            OR lower(name) LIKE '%frances%'
            THEN '#7A5C99'
          WHEN lower(name) LIKE '%lengua castellana%'
            OR lower(name) LIKE '%comunicación%'
            OR lower(name) LIKE '%comunicacion%'
            OR lower(name) LIKE '%latín%'
            OR lower(name) LIKE '%latin%'
            THEN '#A33F5F'
          WHEN lower(name) LIKE '%educación física%'
            OR lower(name) LIKE '%educacion fisica%'
            OR lower(name) LIKE '%crecimiento en armonía%'
            OR lower(name) LIKE '%crecimiento en armonia%'
            THEN '#337C73'
          WHEN lower(name) LIKE '%artística%'
            OR lower(name) LIKE '%artistica%'
            OR lower(name) LIKE '%plástica%'
            OR lower(name) LIKE '%plastica%'
            THEN '#7A5C99'
          WHEN lower(name) LIKE '%música%'
            OR lower(name) LIKE '%musica%'
            OR lower(name) LIKE '%violín%'
            OR lower(name) LIKE '%violin%'
            THEN '#8A6D2F'
          WHEN lower(name) LIKE '%valores%'
            OR lower(name) LIKE '%orientación personal%'
            OR lower(name) LIKE '%orientacion personal%'
            THEN '#4C5F8C'
          WHEN lower(name) LIKE '%tecnolog%'
            OR lower(name) LIKE '%digitalización%'
            OR lower(name) LIKE '%digitalizacion%'
            THEN '#397A87'
          ELSE (ARRAY[
            '#55784C', '#2F6B8A', '#7A5C99', '#B45F3A',
            '#A33F5F', '#337C73', '#8A6D2F', '#4C5F8C'
          ])[1 + (get_byte(decode(substr(md5(lower(name)), 1, 2), 'hex'), 0) % 8)]
        END
      FROM public.subjects
      WHERE color IS NULL
      ON CONFLICT (subject_id) DO NOTHING
    `);
    await queryRunner.query(`
      UPDATE public.subjects AS subject
      SET color = backfill.applied_color
      FROM public.academic_subject_color_backfill_179305 AS backfill
      WHERE subject.id = backfill.subject_id
        AND subject.color IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE public.subjects AS subject
      SET color = NULL
      FROM public.academic_subject_color_backfill_179305 AS backfill
      WHERE subject.id = backfill.subject_id
        AND subject.color = backfill.applied_color
    `);
    await queryRunner.query(`
      DROP TABLE IF EXISTS public.academic_subject_color_backfill_179305
    `);
  }
}
