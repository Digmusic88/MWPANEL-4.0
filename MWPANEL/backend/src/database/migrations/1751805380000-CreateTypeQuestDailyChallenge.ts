import { MigrationInterface, QueryRunner, Table, Index } from 'typeorm';

export class CreateTypeQuestDailyChallenge1751805380000 implements MigrationInterface {
  name = 'CreateTypeQuestDailyChallenge1751805380000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'typequest_daily_challenges',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          {
            name: 'userId',
            type: 'uuid',
            isNullable: false,
          },
          {
            name: 'date',
            type: 'date',
            isNullable: false,
          },
          {
            name: 'challengeType',
            type: 'enum',
            enum: ['speed', 'accuracy', 'endurance', 'combo', 'themed'],
            default: "'speed'",
          },
          {
            name: 'difficulty',
            type: 'enum',
            enum: ['easy', 'medium', 'hard', 'expert'],
            default: "'medium'",
          },
          {
            name: 'ageGroup',
            type: 'enum',
            enum: ['starter', 'explorer', 'master'],
            isNullable: false,
          },
          {
            name: 'title',
            type: 'varchar',
            length: '100',
            isNullable: false,
          },
          {
            name: 'description',
            type: 'text',
            isNullable: false,
          },
          {
            name: 'challengeConfig',
            type: 'jsonb',
            isNullable: false,
          },
          {
            name: 'progress',
            type: 'jsonb',
            isNullable: true,
          },
          {
            name: 'status',
            type: 'enum',
            enum: ['available', 'completed', 'expired', 'locked'],
            default: "'available'",
          },
          {
            name: 'xpEarned',
            type: 'int',
            default: 0,
          },
          {
            name: 'coinsEarned',
            type: 'int',
            default: 0,
          },
          {
            name: 'badgeEarned',
            type: 'varchar',
            length: '50',
            isNullable: true,
          },
          {
            name: 'streakDays',
            type: 'int',
            default: 1,
          },
          {
            name: 'isStreakBonus',
            type: 'boolean',
            default: false,
          },
          {
            name: 'completedAt',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'expiresAt',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'updatedAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
        foreignKeys: [
          {
            name: 'FK_typequest_daily_challenges_userId',
            columnNames: ['userId'],
            referencedTableName: 'users',
            referencedColumnNames: ['id'],
            onDelete: 'CASCADE',
          },
        ],
        indices: [
          {
            name: 'IDX_typequest_daily_challenges_userId_date',
            columnNames: ['userId', 'date'],
            isUnique: true,
          },
          {
            name: 'IDX_typequest_daily_challenges_date_ageGroup',
            columnNames: ['date', 'ageGroup'],
          },
          {
            name: 'IDX_typequest_daily_challenges_challengeType_difficulty',
            columnNames: ['challengeType', 'difficulty'],
          },
          {
            name: 'IDX_typequest_daily_challenges_date',
            columnNames: ['date'],
          },
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('typequest_daily_challenges');
  }
}