import { MigrationInterface, QueryRunner } from 'typeorm';

/** Persistent teacher-defined scales; all calculated grades remain normalized 0-100. */
export class CreateGradingScales1792650000000 implements MigrationInterface {
  name = 'CreateGradingScales1792650000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS grading_scales (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(100) NOT NULL,
        scale_type varchar(50) NOT NULL,
        conversion_rules jsonb NOT NULL,
        is_default boolean NOT NULL DEFAULT false,
        description text,
        created_by_id uuid,
        is_active boolean NOT NULL DEFAULT true,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT chk_grading_scales_type
          CHECK (scale_type IN ('numeric', 'letter', 'emoji', 'descriptive', 'custom')),
        CONSTRAINT fk_grading_scales_created_by
          FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_grading_scales_type ON grading_scales (scale_type)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_grading_scales_active ON grading_scales (is_active)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_grading_scales_default ON grading_scales (is_default)');
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_grading_scales_owner_name_active
      ON grading_scales (created_by_id, name)
      WHERE is_active = true
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS grading_scales');
  }
}
