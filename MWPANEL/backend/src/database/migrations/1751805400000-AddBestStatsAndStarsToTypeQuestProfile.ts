import { MigrationInterface, QueryRunner } from "typeorm";

export class AddBestStatsAndStarsToTypeQuestProfile1751805400000 implements MigrationInterface {
    name = 'AddBestStatsAndStarsToTypeQuestProfile1751805400000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "typequest_profiles" 
            ADD COLUMN "best_wpm" DECIMAL(5,2) DEFAULT 0.00,
            ADD COLUMN "best_accuracy" DECIMAL(5,2) DEFAULT 100.00,
            ADD COLUMN "total_stars" INTEGER DEFAULT 0
        `);
        
        // Initialize best_wpm and best_accuracy from existing daily stats
        await queryRunner.query(`
            UPDATE "typequest_profiles" 
            SET 
                "best_wpm" = COALESCE((
                    SELECT MAX("best_wpm") 
                    FROM "typequest_daily_stats" 
                    WHERE "typequest_daily_stats"."user_id" = "typequest_profiles"."user_id"
                ), 0.00),
                "best_accuracy" = COALESCE((
                    SELECT MAX("best_accuracy") 
                    FROM "typequest_daily_stats" 
                    WHERE "typequest_daily_stats"."user_id" = "typequest_profiles"."user_id"
                ), 100.00)
        `);
        
        // Initialize total_stars from session data
        await queryRunner.query(`
            UPDATE "typequest_profiles" 
            SET "total_stars" = COALESCE((
                SELECT SUM(CAST(COALESCE(
                    CASE 
                        WHEN "session_data" ? 'starsEarned' 
                        THEN CAST("session_data"->>'starsEarned' AS INTEGER)
                        ELSE 0 
                    END, 0) AS INTEGER))
                FROM "typequest_sessions" 
                WHERE "typequest_sessions"."user_id" = "typequest_profiles"."user_id"
                AND "completed" = true
            ), 0)
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "typequest_profiles" 
            DROP COLUMN "total_stars",
            DROP COLUMN "best_accuracy",
            DROP COLUMN "best_wpm"
        `);
    }
}