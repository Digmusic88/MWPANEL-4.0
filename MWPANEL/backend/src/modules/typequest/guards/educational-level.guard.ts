import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Student } from '../../students/entities/student.entity';
import { EducationalLevel } from '../../students/entities/educational-level.entity';

/**
 * Guard que valida si un usuario puede acceder a TypeQuest basado en su nivel educativo
 * Solo permite acceso a estudiantes de Primaria y Secundaria (excluye Infantil)
 */
@Injectable()
export class EducationalLevelGuard implements CanActivate {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(EducationalLevel)
    private readonly educationalLevelRepository: Repository<EducationalLevel>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user: User = request.user;

    // Permitir acceso total a admins y profesores
    if (user.role === 'admin' || user.role === 'teacher') {
      return true;
    }

    // Para familias, verificar si tienen hijos en niveles permitidos
    if (user.role === 'family') {
      return await this.validateFamilyAccess(user.id);
    }

    // Para estudiantes, verificar su nivel educativo directamente
    if (user.role === 'student') {
      return await this.validateStudentAccess(user.id);
    }

    // Cualquier otro rol no tiene acceso
    return false;
  }

  /**
   * Valida si un estudiante puede acceder a TypeQuest basado en su nivel educativo
   */
  private async validateStudentAccess(userId: string): Promise<boolean> {
    try {
      const student = await this.studentRepository.findOne({
        where: { user: { id: userId } },
        relations: ['educationalLevel', 'user'],
      });

      if (!student || !student.educationalLevel) {
        throw new ForbiddenException(
          'Estudiante no encontrado o sin nivel educativo asignado'
        );
      }

      const allowedCodes = ['PRIMARIA', 'SECUNDARIA'];
      const studentLevelCode = student.educationalLevel.code;

      if (!allowedCodes.includes(studentLevelCode)) {
        throw new ForbiddenException(
          `TypeQuest solo está disponible para estudiantes de Educación Primaria y Secundaria. ` +
          `Nivel actual: ${student.educationalLevel.name}`
        );
      }

      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      throw new ForbiddenException(
        'Error al verificar el nivel educativo del estudiante'
      );
    }
  }

  /**
   * Valida si una familia puede acceder a TypeQuest (si tiene hijos en niveles permitidos)
   */
  private async validateFamilyAccess(userId: string): Promise<boolean> {
    try {
      // Buscar estudiantes relacionados con esta familia
      const students = await this.studentRepository
        .createQueryBuilder('student')
        .innerJoin('family_students', 'fs', 'fs.studentId = student.id')
        .innerJoin('families', 'f', 'f.id = fs.familyId')
        .innerJoin('educational_levels', 'el', 'el.id = student.educationalLevelId')
        .where('f.primaryContactId = :userId OR f.secondaryContactId = :userId', { userId })
        .andWhere('el.code IN (:...allowedCodes)', { allowedCodes: ['PRIMARIA', 'SECUNDARIA'] })
        .getMany();

      if (students.length === 0) {
        throw new ForbiddenException(
          'TypeQuest solo está disponible para familias con hijos en Educación Primaria o Secundaria'
        );
      }

      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      throw new ForbiddenException(
        'Error al verificar el acceso familiar a TypeQuest'
      );
    }
  }

  /**
   * Método auxiliar para obtener información del nivel educativo de un usuario
   */
  async getUserEducationalInfo(userId: string) {
    const user = await this.studentRepository.findOne({
      where: { user: { id: userId } },
      relations: ['educationalLevel', 'user'],
    });

    if (!user || !user.educationalLevel) {
      return null;
    }

    return {
      levelCode: user.educationalLevel.code,
      levelName: user.educationalLevel.name,
      hasTypeQuestAccess: ['PRIMARIA', 'SECUNDARIA'].includes(user.educationalLevel.code),
    };
  }
}