import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateHistoricalLessonWorkspaces1793100000000 implements MigrationInterface {
  name = 'CreateHistoricalLessonWorkspaces1793100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE lesson_workspaces ALTER COLUMN subject_assignment_id DROP NOT NULL');
    await queryRunner.query('ALTER TABLE lesson_workspaces ADD COLUMN owner_user_id uuid');
    await queryRunner.query('ALTER TABLE lesson_workspaces ADD COLUMN subject_id uuid');
    await queryRunner.query('ALTER TABLE lesson_workspaces ADD COLUMN academic_year_id uuid');
    await queryRunner.query('ALTER TABLE lesson_workspaces ADD COLUMN is_historical boolean NOT NULL DEFAULT false');

    await queryRunner.query(`
      UPDATE lesson_workspaces workspace
      SET owner_user_id = teacher."userId",
          subject_id = assignment."subjectId",
          academic_year_id = assignment."academicYearId"
      FROM subject_assignments assignment
      INNER JOIN teachers teacher ON teacher.id = assignment."teacherId"
      WHERE assignment.id = workspace.subject_assignment_id
    `);

    await queryRunner.query(`
      ALTER TABLE lesson_workspaces
      ADD CONSTRAINT fk_lesson_workspaces_owner_user
      FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE lesson_workspaces
      ADD CONSTRAINT fk_lesson_workspaces_subject
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE lesson_workspaces
      ADD CONSTRAINT fk_lesson_workspaces_academic_year
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      ALTER TABLE lesson_workspaces
      ADD CONSTRAINT chk_lesson_workspace_context
      CHECK (
        subject_assignment_id IS NOT NULL
        OR (owner_user_id IS NOT NULL AND subject_id IS NOT NULL AND academic_year_id IS NOT NULL)
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_lesson_workspaces_historical_context
      ON lesson_workspaces(owner_user_id, subject_id, academic_year_id)
      WHERE subject_assignment_id IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count }] = await queryRunner.query(
      'SELECT COUNT(*)::int AS count FROM lesson_workspaces WHERE subject_assignment_id IS NULL',
    );
    if (Number(count) > 0) {
      throw new Error('Archive or migrate historical lesson workspaces before rolling this migration back');
    }
    await queryRunner.query('DROP INDEX IF EXISTS uq_lesson_workspaces_historical_context');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP CONSTRAINT IF EXISTS chk_lesson_workspace_context');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP CONSTRAINT IF EXISTS fk_lesson_workspaces_academic_year');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP CONSTRAINT IF EXISTS fk_lesson_workspaces_subject');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP CONSTRAINT IF EXISTS fk_lesson_workspaces_owner_user');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP COLUMN is_historical');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP COLUMN academic_year_id');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP COLUMN subject_id');
    await queryRunner.query('ALTER TABLE lesson_workspaces DROP COLUMN owner_user_id');
    await queryRunner.query('ALTER TABLE lesson_workspaces ALTER COLUMN subject_assignment_id SET NOT NULL');
  }
}
