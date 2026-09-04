import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAgendaCommentDeletion1792730000000 implements MigrationInterface {
  name = 'AddAgendaCommentDeletion1792730000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.staff_meeting_agenda_comments
      ADD COLUMN IF NOT EXISTS deleted_at timestamptz
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.staff_meeting_agenda_comments
      DROP COLUMN IF EXISTS deleted_at
    `);
  }
}
