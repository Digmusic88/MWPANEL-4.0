import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lossless, idempotent bridge from the legacy educational resource catalogue
 * into year-aware lesson libraries. Drive files are referenced, not copied.
 */
export class MigrateLegacyResourcesToLessons1793110000000 implements MigrationInterface {
  name = 'MigrateLegacyResourcesToLessons1793110000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE lesson_folders ADD COLUMN legacy_source_key varchar(64)');
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_lesson_folders_legacy_source
      ON lesson_folders(workspace_id, legacy_source_key)
      WHERE legacy_source_key IS NOT NULL
    `);
    await queryRunner.query('ALTER TABLE lesson_resources ADD COLUMN legacy_resource_id uuid');
    await queryRunner.query(`
      ALTER TABLE lesson_resources
      ADD CONSTRAINT fk_lesson_resources_legacy_resource
      FOREIGN KEY (legacy_resource_id) REFERENCES educational_resources(id) ON DELETE RESTRICT
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX uq_lesson_resources_legacy_resource
      ON lesson_resources(legacy_resource_id)
      WHERE legacy_resource_id IS NOT NULL
    `);

    await queryRunner.query(`
      INSERT INTO lesson_workspaces (
        id, subject_assignment_id, owner_user_id, subject_id, academic_year_id,
        is_historical, name, description, is_active, is_archived, created_at, updated_at
      )
      SELECT
        gen_random_uuid(), NULL, source."authorId", source."subjectId", source."academicYearId",
        true,
        'Archivo ' || year.name || ' · ' || subject.name,
        'Materiales recuperados del catálogo anterior. Conservan autoría, orden, visibilidad y referencia original.',
        true, false, MIN(source."createdAt"), MAX(source."updatedAt")
      FROM educational_resources source
      INNER JOIN academic_years year ON year.id = source."academicYearId"
      INNER JOIN subjects subject ON subject.id = source."subjectId"
      GROUP BY source."authorId", source."subjectId", source."academicYearId", year.name, subject.name
      ON CONFLICT (owner_user_id, subject_id, academic_year_id)
        WHERE subject_assignment_id IS NULL
      DO NOTHING
    `);

    await queryRunner.query(`
      WITH folder_sources AS (
        SELECT
          workspace.id AS workspace_id,
          COALESCE('folder:' || source."folderId"::text, 'general') AS source_key,
          COALESCE(folder.name, 'Materiales generales') AS folder_name,
          MAX(folder.description) AS folder_description,
          MIN(COALESCE(folder."displayOrder", source."displayOrder", 0)) AS order_index,
          MIN(source."createdAt") AS created_at,
          MAX(source."updatedAt") AS updated_at
        FROM educational_resources source
        INNER JOIN lesson_workspaces workspace
          ON workspace.subject_assignment_id IS NULL
         AND workspace.owner_user_id = source."authorId"
         AND workspace.subject_id = source."subjectId"
         AND workspace.academic_year_id = source."academicYearId"
        LEFT JOIN resource_folders folder ON folder.id = source."folderId"
        GROUP BY workspace.id, source_key, folder.name
      )
      INSERT INTO lesson_folders (
        id, workspace_id, name, description, order_index, is_active,
        legacy_source_key, created_at, updated_at
      )
      SELECT
        gen_random_uuid(), workspace_id, folder_name, folder_description,
        ROW_NUMBER() OVER (PARTITION BY workspace_id ORDER BY order_index, folder_name) - 1,
        true, source_key, created_at, updated_at
      FROM folder_sources
      ON CONFLICT (workspace_id, legacy_source_key)
        WHERE legacy_source_key IS NOT NULL
      DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO lesson_resources (
        id, lesson_folder_id, type, title, description,
        drive_file_id, file_name, mime_type, file_size, web_view_link, download_link,
        external_url, visibility, order_index, tags, is_active, created_by_id,
        created_at, updated_at, view_count, download_count, legacy_resource_id
      )
      SELECT
        gen_random_uuid(), target_folder.id, 'FILE', source.title, source.description,
        source."driveFileId", source."driveFileName", source."mimeType", source."fileSize",
        source."webViewLink", source."downloadLink", source."externalUrl",
        CASE
          WHEN source."isPublic" THEN 'PUBLIC'
          WHEN EXISTS (SELECT 1 FROM resource_assignments assignment WHERE assignment."resourceId" = source.id) THEN 'CLASS'
          ELSE 'PRIVATE'
        END::lesson_resource_visibility_enum,
        COALESCE(source."displayOrder", 0),
        CASE
          WHEN NULLIF(BTRIM(source.tags), '') IS NULL THEN ARRAY[]::text[]
          ELSE regexp_split_to_array(BTRIM(source.tags), '\\s*,\\s*')
        END,
        source."isActive", source."authorId", source."createdAt", source."updatedAt",
        source.views, source.downloads, source.id
      FROM educational_resources source
      INNER JOIN lesson_workspaces workspace
        ON workspace.subject_assignment_id IS NULL
       AND workspace.owner_user_id = source."authorId"
       AND workspace.subject_id = source."subjectId"
       AND workspace.academic_year_id = source."academicYearId"
      INNER JOIN lesson_folders target_folder
        ON target_folder.workspace_id = workspace.id
       AND target_folder.legacy_source_key = COALESCE('folder:' || source."folderId"::text, 'general')
      ON CONFLICT (legacy_resource_id)
        WHERE legacy_resource_id IS NOT NULL
      DO NOTHING
    `);

    // Preserve explicitly selected students and expand legacy group audiences.
    await queryRunner.query(`
      INSERT INTO lesson_resource_shares (
        id, resource_id, shared_with_id, shared_by_id, permission_level,
        is_active, created_at, updated_at
      )
      SELECT DISTINCT
        gen_random_uuid(), migrated.id, audience.user_id, assignment."assignedById", 'view',
        source."isActive", assignment."assignedAt", assignment."assignedAt"
      FROM resource_assignments assignment
      INNER JOIN educational_resources source ON source.id = assignment."resourceId"
      INNER JOIN lesson_resources migrated ON migrated.legacy_resource_id = source.id
      CROSS JOIN LATERAL (
        SELECT assignment."studentId" AS user_id WHERE assignment."studentId" IS NOT NULL
        UNION
        SELECT student."userId" AS user_id
        FROM class_students member
        INNER JOIN students student ON student.id = member."studentId"
        WHERE member."classId" = assignment."classGroupId"
          AND assignment."classGroupId" IS NOT NULL
      ) audience
      WHERE audience.user_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM lesson_resource_shares existing
          WHERE existing.resource_id = migrated.id
            AND existing.shared_with_id = audience.user_id
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM lesson_resource_shares share
      USING lesson_resources resource
      WHERE share.resource_id = resource.id
        AND resource.legacy_resource_id IS NOT NULL
    `);
    await queryRunner.query('DELETE FROM lesson_resources WHERE legacy_resource_id IS NOT NULL');
    await queryRunner.query(`
      DELETE FROM lesson_folders folder
      WHERE folder.legacy_source_key IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM lesson_resources resource WHERE resource.lesson_folder_id = folder.id)
    `);
    await queryRunner.query(`
      DELETE FROM lesson_workspaces workspace
      WHERE workspace.is_historical = true
        AND workspace.subject_assignment_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM lesson_folders folder WHERE folder.workspace_id = workspace.id)
    `);
    await queryRunner.query('DROP INDEX IF EXISTS uq_lesson_resources_legacy_resource');
    await queryRunner.query('ALTER TABLE lesson_resources DROP CONSTRAINT IF EXISTS fk_lesson_resources_legacy_resource');
    await queryRunner.query('ALTER TABLE lesson_resources DROP COLUMN legacy_resource_id');
    await queryRunner.query('DROP INDEX IF EXISTS uq_lesson_folders_legacy_source');
    await queryRunner.query('ALTER TABLE lesson_folders DROP COLUMN legacy_source_key');
  }
}
