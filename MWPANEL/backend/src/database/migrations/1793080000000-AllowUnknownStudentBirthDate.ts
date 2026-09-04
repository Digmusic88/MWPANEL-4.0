import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A missing date of birth is unknown data, not today's date. This makes the
 * canonical student field match the already-nullable user profile field.
 */
export class AllowUnknownStudentBirthDate1793080000000 implements MigrationInterface {
  name = 'AllowUnknownStudentBirthDate1793080000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "students" ALTER COLUMN "birthDate" DROP NOT NULL');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const [{ count }] = await queryRunner.query(
      'SELECT COUNT(*)::int AS count FROM "students" WHERE "birthDate" IS NULL',
    );
    if (Number(count) > 0) {
      throw new Error('Cannot restore NOT NULL while students with an unknown birth date exist');
    }
    await queryRunner.query('ALTER TABLE "students" ALTER COLUMN "birthDate" SET NOT NULL');
  }
}
