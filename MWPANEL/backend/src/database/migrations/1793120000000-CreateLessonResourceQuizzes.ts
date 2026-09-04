import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLessonResourceQuizzes1793120000000 implements MigrationInterface {
  name = 'CreateLessonResourceQuizzes1793120000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "lesson_quiz_question_type_enum" AS ENUM (
          'single_choice', 'multiple_choice', 'true_false', 'fill_blank',
          'matching', 'ordering', 'image_hotspot'
        );
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "lesson_resource_quizzes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "lesson_resource_id" uuid NOT NULL,
        "title" varchar(255) NOT NULL,
        "instructions" text,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_by_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lesson_resource_quizzes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lesson_resource_quizzes_resource" FOREIGN KEY ("lesson_resource_id") REFERENCES "lesson_resources"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_lesson_resource_quizzes_creator" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_lesson_resource_quizzes_resource" ON "lesson_resource_quizzes" ("lesson_resource_id", "is_active")`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "lesson_quiz_questions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "quiz_id" uuid NOT NULL,
        "type" "lesson_quiz_question_type_enum" NOT NULL,
        "prompt" text NOT NULL,
        "options" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "correct_answer" jsonb NOT NULL,
        "explanation" text,
        "points" decimal(7,2) NOT NULL DEFAULT 1,
        "order_index" integer NOT NULL DEFAULT 0,
        "ignore_accents" boolean NOT NULL DEFAULT true,
        "case_sensitive" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_lesson_quiz_questions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lesson_quiz_questions_quiz" FOREIGN KEY ("quiz_id") REFERENCES "lesson_resource_quizzes"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_lesson_quiz_questions_quiz" ON "lesson_quiz_questions" ("quiz_id", "order_index")`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "lesson_quiz_attempts" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "quiz_id" uuid NOT NULL,
        "task_id" uuid,
        "student_id" uuid NOT NULL,
        "answers" jsonb,
        "started_at" timestamptz NOT NULL DEFAULT now(),
        "media_started_at" timestamptz,
        "submitted_at" timestamptz,
        "score" decimal(8,2),
        "max_score" decimal(8,2),
        "percentage" decimal(5,2),
        "duration_seconds" integer,
        "media_watched_seconds" integer NOT NULL DEFAULT 0,
        "media_duration_seconds" integer,
        "pause_count" integer NOT NULL DEFAULT 0,
        "seek_forward_seconds" integer NOT NULL DEFAULT 0,
        "focus_loss_count" integer NOT NULL DEFAULT 0,
        "max_playback_rate" decimal(4,2) NOT NULL DEFAULT 1,
        "anomaly_flags" text[] NOT NULL DEFAULT '{}',
        "telemetry_version" integer NOT NULL DEFAULT 1,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lesson_quiz_attempts" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lesson_quiz_attempts_quiz" FOREIGN KEY ("quiz_id") REFERENCES "lesson_resource_quizzes"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_lesson_quiz_attempts_task" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_lesson_quiz_attempts_student" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_lesson_quiz_attempt_task_student" ON "lesson_quiz_attempts" ("quiz_id", "task_id", "student_id") WHERE "task_id" IS NOT NULL`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_lesson_quiz_attempts_results" ON "lesson_quiz_attempts" ("quiz_id", "task_id", "submitted_at")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "lesson_quiz_attempts"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "lesson_quiz_questions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "lesson_resource_quizzes"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "lesson_quiz_question_type_enum"`);
  }
}
