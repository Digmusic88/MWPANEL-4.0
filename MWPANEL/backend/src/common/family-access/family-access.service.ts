import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FamilyStudent } from '../../modules/users/entities/family.entity';

/**
 * Autorización RGPD familia→alumno reutilizable (espejo de TeacherAccessService).
 * Verdadero si `userId` (User.id del JWT) es contacto primario o secundario de
 * una familia con relación de tutela sobre `studentId`.
 */
@Injectable()
export class FamilyAccessService {
  constructor(
    @InjectRepository(FamilyStudent) private readonly fsRepo: Repository<FamilyStudent>,
  ) {}

  async canFamilyAccessStudent(userId: string, studentId: string): Promise<boolean> {
    if (!userId || !studentId) return false;
    const row = await this.fsRepo
      .createQueryBuilder('fs')
      .innerJoin('fs.family', 'f')
      .where('fs.studentId = :studentId', { studentId })
      .andWhere('(f.primaryContactId = :userId OR f.secondaryContactId = :userId)', { userId })
      .getOne();
    return !!row;
  }

  async getAccessibleStudentIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const rows: Array<{ studentId: string }> = await this.fsRepo
      .createQueryBuilder('fs')
      .innerJoin('fs.family', 'family')
      .innerJoin('fs.student', 'student')
      .innerJoin('student.user', 'studentUser')
      .where(
        '(family.primaryContactId = :userId OR family.secondaryContactId = :userId)',
        { userId }
      )
      .andWhere('studentUser.isActive = :active', { active: true })
      .select('fs.studentId', 'studentId')
      .distinct(true)
      .getRawMany();
    return rows.map(row => row.studentId);
  }

  async getAccessibleFamilyIds(userId: string): Promise<string[]> {
    if (!userId) return [];
    const rows: Array<{ familyId: string }> = await this.fsRepo.query(
      `SELECT id AS "familyId" FROM families
        WHERE "primaryContactId" = $1 OR "secondaryContactId" = $1
        ORDER BY id`,
      [userId]
    );
    return rows.map(row => row.familyId);
  }

  async canFamilyAccessFamily(userId: string, familyId: string): Promise<boolean> {
    if (!userId || !familyId) return false;
    return (await this.getAccessibleFamilyIds(userId)).includes(familyId);
  }

  async canFamilyAccessClassGroup(
    userId: string,
    classGroupId: string
  ): Promise<boolean> {
    if (!userId || !classGroupId) return false;
    const row = await this.fsRepo
      .createQueryBuilder('fs')
      .innerJoin('fs.family', 'family')
      .innerJoin(
        'class_students',
        'classStudent',
        '"classStudent"."studentId" = fs."studentId" AND "classStudent"."classId" = :classGroupId',
        { classGroupId }
      )
      .where(
        '(family.primaryContactId = :userId OR family.secondaryContactId = :userId)',
        { userId }
      )
      .getOne();
    return !!row;
  }
}
