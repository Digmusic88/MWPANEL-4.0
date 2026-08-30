import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStudentNeedGroups1791710000000 implements MigrationInterface {
  name = 'CreateStudentNeedGroups1791710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "student_need_groups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(255) NOT NULL,
        "description" text,
        "academicYearId" uuid NOT NULL,
        "createdBy" uuid,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_student_need_groups" PRIMARY KEY ("id"),
        CONSTRAINT "FK_sng_academic_year" FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_sng_created_by" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "student_need_group_members" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "needGroupId" uuid NOT NULL,
        "studentId" uuid NOT NULL,
        "assignedBy" uuid,
        "assignedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_student_need_group_members" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_sngm_group_student" UNIQUE ("needGroupId", "studentId"),
        CONSTRAINT "FK_sngm_group" FOREIGN KEY ("needGroupId") REFERENCES "student_need_groups"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_sngm_student" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_sngm_assigned_by" FOREIGN KEY ("assignedBy") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX "IDX_sngm_student" ON "student_need_group_members" ("studentId")`);
    await queryRunner.query(`CREATE INDEX "IDX_sngm_group" ON "student_need_group_members" ("needGroupId")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "student_need_group_members"`);
    await queryRunner.query(`DROP TABLE "student_need_groups"`);
  }
}
