import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Corrige recordatorios de Test Yourself que permanecieron pendientes después
 * de existir una calificación real. Es idempotente y no altera exam_grades.
 */
export class SyncGradedExamSubmissions1792640000000 implements MigrationInterface {
  name = 'SyncGradedExamSubmissions1792640000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO task_submissions (
        id, "taskId", "studentId", status, "isExamNotification", content,
        grade, "finalGrade", "isGraded", "gradedAt", "createdAt", "updatedAt"
      )
      SELECT
        gen_random_uuid(), eg.task_id, eg.student_id, 'graded', true,
        'Examen calificado', eg.numeric_grade, eg.numeric_grade, true,
        COALESCE(eg.graded_at, eg.updated_at, eg.created_at, NOW()),
        COALESCE(eg.created_at, NOW()),
        COALESCE(eg.updated_at, eg.graded_at, eg.created_at, NOW())
      FROM exam_grades eg
      ON CONFLICT ("taskId", "studentId") DO UPDATE SET
        status = 'graded',
        "isExamNotification" = true,
        grade = EXCLUDED.grade,
        "finalGrade" = EXCLUDED."finalGrade",
        "isGraded" = true,
        "gradedAt" = EXCLUDED."gradedAt",
        "updatedAt" = EXCLUDED."updatedAt"
    `);
  }

  public async down(): Promise<void> {
    // Corrección de datos forward-only: no es posible reconstruir con certeza
    // qué recordatorios estaban pendientes antes de recibir la calificación.
  }
}
