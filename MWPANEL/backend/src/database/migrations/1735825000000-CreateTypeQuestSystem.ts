import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateTypeQuestSystem1735825000000 implements MigrationInterface {
    name = 'CreateTypeQuestSystem1735825000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Create TypeQuest profiles table
        await queryRunner.query(`
            CREATE TABLE "typequest_profiles" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "level" integer NOT NULL DEFAULT '1',
                "xp" integer NOT NULL DEFAULT '0',
                "total_time_played" integer NOT NULL DEFAULT '0',
                "accuracy_average" numeric(5,2) NOT NULL DEFAULT '100.00',
                "wpm_average" numeric(5,2) NOT NULL DEFAULT '0.00',
                "current_streak" integer NOT NULL DEFAULT '0',
                "coins" integer NOT NULL DEFAULT '0',
                "age_group" character varying NOT NULL DEFAULT 'explorer',
                "preferred_language" character varying(2) NOT NULL DEFAULT 'es',
                "avatar_config" jsonb NOT NULL DEFAULT '{}',
                "last_played_at" TIMESTAMP,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_profiles" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_typequest_profiles_user_id" UNIQUE ("user_id"),
                CONSTRAINT "FK_typequest_profiles_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "CHK_typequest_profiles_age_group" CHECK ("age_group" IN ('starter', 'explorer', 'master')),
                CONSTRAINT "CHK_typequest_profiles_language" CHECK ("preferred_language" IN ('es', 'en'))
            )
        `);

        // Create game sessions table
        await queryRunner.query(`
            CREATE TABLE "typequest_sessions" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "game_type" character varying NOT NULL,
                "language" character varying(2) NOT NULL,
                "start_time" TIMESTAMP NOT NULL DEFAULT now(),
                "end_time" TIMESTAMP,
                "duration" integer NOT NULL DEFAULT '0',
                "wpm_average" numeric(5,2) NOT NULL DEFAULT '0.00',
                "accuracy" numeric(5,2) NOT NULL DEFAULT '100.00',
                "errors_count" integer NOT NULL DEFAULT '0',
                "characters_typed" integer NOT NULL DEFAULT '0',
                "words_completed" integer NOT NULL DEFAULT '0',
                "xp_earned" integer NOT NULL DEFAULT '0',
                "coins_earned" integer NOT NULL DEFAULT '0',
                "completed" boolean NOT NULL DEFAULT false,
                "lesson_id" character varying,
                "session_data" jsonb,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_sessions" PRIMARY KEY ("id"),
                CONSTRAINT "FK_typequest_sessions_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        // Create achievements table
        await queryRunner.query(`
            CREATE TABLE "typequest_achievements" (
                "id" character varying NOT NULL,
                "name" character varying NOT NULL,
                "description" character varying NOT NULL,
                "icon" character varying NOT NULL,
                "category" character varying NOT NULL,
                "age_groups" jsonb NOT NULL DEFAULT '[]',
                "requirements" jsonb NOT NULL,
                "xp_reward" integer NOT NULL DEFAULT '0',
                "coin_reward" integer NOT NULL DEFAULT '0',
                "is_active" boolean NOT NULL DEFAULT true,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_achievements" PRIMARY KEY ("id"),
                CONSTRAINT "CHK_typequest_achievements_category" CHECK ("category" IN ('speed', 'accuracy', 'consistency', 'exploration', 'social', 'special'))
            )
        `);

        // Create user achievements junction table
        await queryRunner.query(`
            CREATE TABLE "typequest_user_achievements" (
                "user_id" uuid NOT NULL,
                "achievement_id" character varying NOT NULL,
                "unlocked_at" TIMESTAMP NOT NULL DEFAULT now(),
                "session_id" uuid,
                CONSTRAINT "PK_typequest_user_achievements" PRIMARY KEY ("user_id", "achievement_id"),
                CONSTRAINT "FK_typequest_user_achievements_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_user_achievements_achievement_id" FOREIGN KEY ("achievement_id") REFERENCES "typequest_achievements"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_user_achievements_session_id" FOREIGN KEY ("session_id") REFERENCES "typequest_sessions"("id") ON DELETE SET NULL ON UPDATE NO ACTION
            )
        `);

        // Create daily challenges table
        await queryRunner.query(`
            CREATE TABLE "typequest_daily_challenges" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "date" date NOT NULL,
                "age_group" character varying NOT NULL,
                "title" character varying NOT NULL,
                "description" character varying NOT NULL,
                "game_type" character varying NOT NULL,
                "language" character varying(2) NOT NULL,
                "target_wpm" integer,
                "target_accuracy" numeric(5,2),
                "target_time" integer,
                "xp_reward" integer NOT NULL DEFAULT '50',
                "coin_reward" integer NOT NULL DEFAULT '25',
                "is_active" boolean NOT NULL DEFAULT true,
                "challenge_data" jsonb,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_daily_challenges" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_typequest_daily_challenges_date_age_group" UNIQUE ("date", "age_group")
            )
        `);

        // Create user daily challenge completions table
        await queryRunner.query(`
            CREATE TABLE "typequest_daily_challenge_completions" (
                "user_id" uuid NOT NULL,
                "challenge_id" uuid NOT NULL,
                "completed_at" TIMESTAMP NOT NULL DEFAULT now(),
                "session_id" uuid,
                "wpm_achieved" numeric(5,2),
                "accuracy_achieved" numeric(5,2),
                "time_taken" integer,
                "xp_earned" integer NOT NULL DEFAULT '0',
                "coins_earned" integer NOT NULL DEFAULT '0',
                CONSTRAINT "PK_typequest_daily_challenge_completions" PRIMARY KEY ("user_id", "challenge_id"),
                CONSTRAINT "FK_typequest_daily_challenge_completions_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_daily_challenge_completions_challenge_id" FOREIGN KEY ("challenge_id") REFERENCES "typequest_daily_challenges"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_daily_challenge_completions_session_id" FOREIGN KEY ("session_id") REFERENCES "typequest_sessions"("id") ON DELETE SET NULL ON UPDATE NO ACTION
            )
        `);

        // Create lessons table
        await queryRunner.query(`
            CREATE TABLE "typequest_lessons" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "title" character varying NOT NULL,
                "description" character varying,
                "difficulty" integer NOT NULL DEFAULT '1',
                "age_group" character varying NOT NULL,
                "lesson_order" integer NOT NULL DEFAULT '0',
                "prerequisite_lessons" jsonb NOT NULL DEFAULT '[]',
                "content_es" jsonb NOT NULL,
                "content_en" jsonb NOT NULL,
                "is_active" boolean NOT NULL DEFAULT true,
                "is_generated" boolean NOT NULL DEFAULT false,
                "tags" jsonb NOT NULL DEFAULT '[]',
                "estimated_time" integer NOT NULL DEFAULT '10',
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_lessons" PRIMARY KEY ("id"),
                CONSTRAINT "CHK_typequest_lessons_difficulty" CHECK ("difficulty" >= 1 AND "difficulty" <= 10)
            )
        `);

        // Create user lesson progress table
        await queryRunner.query(`
            CREATE TABLE "typequest_user_lesson_progress" (
                "user_id" uuid NOT NULL,
                "lesson_id" uuid NOT NULL,
                "started_at" TIMESTAMP NOT NULL DEFAULT now(),
                "completed_at" TIMESTAMP,
                "best_wpm" numeric(5,2),
                "best_accuracy" numeric(5,2),
                "attempts_count" integer NOT NULL DEFAULT '0',
                "is_unlocked" boolean NOT NULL DEFAULT false,
                "is_completed" boolean NOT NULL DEFAULT false,
                CONSTRAINT "PK_typequest_user_lesson_progress" PRIMARY KEY ("user_id", "lesson_id"),
                CONSTRAINT "FK_typequest_user_lesson_progress_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_user_lesson_progress_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "typequest_lessons"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        // Create daily statistics table
        await queryRunner.query(`
            CREATE TABLE "typequest_daily_stats" (
                "user_id" uuid NOT NULL,
                "date" date NOT NULL,
                "time_played" integer NOT NULL DEFAULT '0',
                "sessions_count" integer NOT NULL DEFAULT '0',
                "best_wpm" numeric(5,2) NOT NULL DEFAULT '0.00',
                "best_accuracy" numeric(5,2) NOT NULL DEFAULT '0.00',
                "xp_earned" integer NOT NULL DEFAULT '0',
                "coins_earned" integer NOT NULL DEFAULT '0',
                "games_completed" integer NOT NULL DEFAULT '0',
                "lessons_completed" integer NOT NULL DEFAULT '0',
                "achievements_unlocked" integer NOT NULL DEFAULT '0',
                "daily_challenge_completed" boolean NOT NULL DEFAULT false,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_daily_stats" PRIMARY KEY ("user_id", "date"),
                CONSTRAINT "FK_typequest_daily_stats_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        // Create leaderboard entries table (for faster queries)
        await queryRunner.query(`
            CREATE TABLE "typequest_leaderboard_entries" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" uuid NOT NULL,
                "leaderboard_type" character varying NOT NULL,
                "timeframe" character varying NOT NULL,
                "score" numeric(10,2) NOT NULL DEFAULT '0.00',
                "rank" integer NOT NULL DEFAULT '0',
                "additional_data" jsonb,
                "calculated_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_leaderboard_entries" PRIMARY KEY ("id"),
                CONSTRAINT "FK_typequest_leaderboard_entries_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "UQ_typequest_leaderboard_entries" UNIQUE ("user_id", "leaderboard_type", "timeframe")
            )
        `);

        // Create avatar items table
        await queryRunner.query(`
            CREATE TABLE "typequest_avatar_items" (
                "id" character varying NOT NULL,
                "name" character varying NOT NULL,
                "description" character varying,
                "category" character varying NOT NULL,
                "item_type" character varying NOT NULL,
                "rarity" character varying NOT NULL DEFAULT 'common',
                "coin_price" integer NOT NULL DEFAULT '0',
                "level_required" integer NOT NULL DEFAULT '1',
                "age_groups" jsonb NOT NULL DEFAULT '[]',
                "image_url" character varying,
                "is_available" boolean NOT NULL DEFAULT true,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_avatar_items" PRIMARY KEY ("id"),
                CONSTRAINT "CHK_typequest_avatar_items_category" CHECK ("category" IN ('base', 'hair', 'clothes', 'accessories')),
                CONSTRAINT "CHK_typequest_avatar_items_rarity" CHECK ("rarity" IN ('common', 'rare', 'epic', 'legendary'))
            )
        `);

        // Create user avatar items table (purchased items)
        await queryRunner.query(`
            CREATE TABLE "typequest_user_avatar_items" (
                "user_id" uuid NOT NULL,
                "item_id" character varying NOT NULL,
                "purchased_at" TIMESTAMP NOT NULL DEFAULT now(),
                "coin_cost" integer NOT NULL DEFAULT '0',
                CONSTRAINT "PK_typequest_user_avatar_items" PRIMARY KEY ("user_id", "item_id"),
                CONSTRAINT "FK_typequest_user_avatar_items_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_user_avatar_items_item_id" FOREIGN KEY ("item_id") REFERENCES "typequest_avatar_items"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        // Create multiplayer rooms table
        await queryRunner.query(`
            CREATE TABLE "typequest_multiplayer_rooms" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "room_code" character varying NOT NULL,
                "game_type" character varying NOT NULL,
                "language" character varying(2) NOT NULL,
                "max_players" integer NOT NULL DEFAULT '4',
                "current_players" integer NOT NULL DEFAULT '0',
                "status" character varying NOT NULL DEFAULT 'waiting',
                "host_user_id" uuid NOT NULL,
                "room_settings" jsonb,
                "started_at" TIMESTAMP,
                "ended_at" TIMESTAMP,
                "created_at" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_typequest_multiplayer_rooms" PRIMARY KEY ("id"),
                CONSTRAINT "FK_typequest_multiplayer_rooms_host_user_id" FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "UQ_typequest_multiplayer_rooms_code" UNIQUE ("room_code"),
                CONSTRAINT "CHK_typequest_multiplayer_rooms_status" CHECK ("status" IN ('waiting', 'playing', 'finished', 'cancelled'))
            )
        `);

        // Create multiplayer room participants table
        await queryRunner.query(`
            CREATE TABLE "typequest_multiplayer_participants" (
                "room_id" uuid NOT NULL,
                "user_id" uuid NOT NULL,
                "joined_at" TIMESTAMP NOT NULL DEFAULT now(),
                "left_at" TIMESTAMP,
                "final_wpm" numeric(5,2),
                "final_accuracy" numeric(5,2),
                "final_rank" integer,
                "is_ready" boolean NOT NULL DEFAULT false,
                "is_active" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_typequest_multiplayer_participants" PRIMARY KEY ("room_id", "user_id"),
                CONSTRAINT "FK_typequest_multiplayer_participants_room_id" FOREIGN KEY ("room_id") REFERENCES "typequest_multiplayer_rooms"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "FK_typequest_multiplayer_participants_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `);

        // Create indexes for better performance
        await queryRunner.query(`CREATE INDEX "IDX_typequest_sessions_user_id" ON "typequest_sessions" ("user_id")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_sessions_game_type" ON "typequest_sessions" ("game_type")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_sessions_start_time" ON "typequest_sessions" ("start_time")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_daily_stats_user_date" ON "typequest_daily_stats" ("user_id", "date")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_daily_stats_date" ON "typequest_daily_stats" ("date")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_daily_challenges_date" ON "typequest_daily_challenges" ("date")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_daily_challenges_age_group" ON "typequest_daily_challenges" ("age_group")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_lessons_age_group" ON "typequest_lessons" ("age_group")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_lessons_difficulty" ON "typequest_lessons" ("difficulty")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_leaderboard_type_timeframe" ON "typequest_leaderboard_entries" ("leaderboard_type", "timeframe")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_leaderboard_rank" ON "typequest_leaderboard_entries" ("rank")`);
        await queryRunner.query(`CREATE INDEX "IDX_typequest_multiplayer_rooms_status" ON "typequest_multiplayer_rooms" ("status")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Drop indexes
        await queryRunner.query(`DROP INDEX "IDX_typequest_multiplayer_rooms_status"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_leaderboard_rank"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_leaderboard_type_timeframe"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_lessons_difficulty"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_lessons_age_group"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_daily_challenges_age_group"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_daily_challenges_date"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_daily_stats_date"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_daily_stats_user_date"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_sessions_start_time"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_sessions_game_type"`);
        await queryRunner.query(`DROP INDEX "IDX_typequest_sessions_user_id"`);

        // Drop tables in reverse order
        await queryRunner.query(`DROP TABLE "typequest_multiplayer_participants"`);
        await queryRunner.query(`DROP TABLE "typequest_multiplayer_rooms"`);
        await queryRunner.query(`DROP TABLE "typequest_user_avatar_items"`);
        await queryRunner.query(`DROP TABLE "typequest_avatar_items"`);
        await queryRunner.query(`DROP TABLE "typequest_leaderboard_entries"`);
        await queryRunner.query(`DROP TABLE "typequest_daily_stats"`);
        await queryRunner.query(`DROP TABLE "typequest_user_lesson_progress"`);
        await queryRunner.query(`DROP TABLE "typequest_lessons"`);
        await queryRunner.query(`DROP TABLE "typequest_daily_challenge_completions"`);
        await queryRunner.query(`DROP TABLE "typequest_daily_challenges"`);
        await queryRunner.query(`DROP TABLE "typequest_user_achievements"`);
        await queryRunner.query(`DROP TABLE "typequest_achievements"`);
        await queryRunner.query(`DROP TABLE "typequest_sessions"`);
        await queryRunner.query(`DROP TABLE "typequest_profiles"`);
    }
}