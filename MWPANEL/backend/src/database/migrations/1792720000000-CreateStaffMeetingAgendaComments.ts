import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStaffMeetingAgendaComments1792720000000 implements MigrationInterface {
  name = 'CreateStaffMeetingAgendaComments1792720000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.staff_meeting_agenda_comments (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        agenda_id uuid NOT NULL,
        author_id uuid,
        parent_comment_id uuid,
        content text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT staff_agenda_comments_content_not_blank CHECK (btrim(content) <> ''),
        CONSTRAINT staff_agenda_comments_agenda_fk
          FOREIGN KEY (agenda_id) REFERENCES public.staff_meeting_agenda(id) ON DELETE CASCADE,
        CONSTRAINT staff_agenda_comments_author_fk
          FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE SET NULL,
        CONSTRAINT staff_agenda_comments_parent_fk
          FOREIGN KEY (parent_comment_id) REFERENCES public.staff_meeting_agenda_comments(id) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_staff_agenda_comments_agenda_created"
      ON public.staff_meeting_agenda_comments (agenda_id, created_at)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_staff_agenda_comments_parent"
      ON public.staff_meeting_agenda_comments (parent_comment_id)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS public.staff_meeting_agenda_comments');
  }
}
