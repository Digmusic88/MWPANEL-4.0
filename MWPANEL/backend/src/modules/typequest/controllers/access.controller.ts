import { Controller, Get, UseGuards, HttpException, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { EducationalLevelGuard } from '../guards/educational-level.guard';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Student } from '../../students/entities/student.entity';
import { EducationalLevel } from '../../students/entities/educational-level.entity';

@ApiTags('TypeQuest Access Control')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('typequest/access')
export class TypeQuestAccessController {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(EducationalLevel)
    private readonly educationalLevelRepository: Repository<EducationalLevel>,
  ) {}

  @Get('check')
  @ApiOperation({ summary: 'Check if current user has access to TypeQuest' })
  @ApiResponse({ status: 200, description: 'Access check completed' })
  async checkAccess(@CurrentUser() user: User) {
    try {
      // Admins y profesores siempre tienen acceso
      if (user.role === 'admin' || user.role === 'teacher') {
        return {
          success: true,
          hasAccess: true,
          reason: 'Usuario con rol privilegiado',
          userRole: user.role,
          educationalLevel: null,
        };
      }

      // Para estudiantes, verificar nivel educativo
      if (user.role === 'student') {
        const student = await this.studentRepository.findOne({
          where: { user: { id: user.id } },
          relations: ['educationalLevel', 'user'],
        });

        if (!student || !student.educationalLevel) {
          return {
            success: true,
            hasAccess: false,
            reason: 'Estudiante sin nivel educativo asignado',
            userRole: user.role,
            educationalLevel: null,
          };
        }

        const allowedCodes = ['PRIMARIA', 'SECUNDARIA'];
        const hasAccess = allowedCodes.includes(student.educationalLevel.code);

        return {
          success: true,
          hasAccess,
          reason: hasAccess 
            ? 'Estudiante en nivel educativo permitido'
            : `TypeQuest no disponible para ${student.educationalLevel.name}`,
          userRole: user.role,
          educationalLevel: {
            code: student.educationalLevel.code,
            name: student.educationalLevel.name,
            isAllowed: hasAccess,
          },
        };
      }

      // Para familias, verificar si tienen hijos en niveles permitidos
      if (user.role === 'family') {
        const studentsInAllowedLevels = await this.studentRepository
          .createQueryBuilder('student')
          .innerJoin('family_students', 'fs', 'fs."studentId" = student.id')
          .innerJoin('families', 'f', 'f.id = fs."familyId"')
          .innerJoin('educational_levels', 'el', 'el.id = student."educationalLevelId"')
          .where('f."primaryContactId" = :userId OR f."secondaryContactId" = :userId', { userId: user.id })
          .andWhere('el.code IN (:...allowedCodes)', { allowedCodes: ['PRIMARIA', 'SECUNDARIA'] })
          .select(['student.id', 'el.code', 'el.name'])
          .getRawMany();

        const hasAccess = studentsInAllowedLevels.length > 0;

        return {
          success: true,
          hasAccess,
          reason: hasAccess 
            ? `Familia con ${studentsInAllowedLevels.length} hijo(s) en niveles permitidos`
            : 'Familia sin hijos en Educación Primaria o Secundaria',
          userRole: user.role,
          educationalLevel: null,
          childrenInAllowedLevels: studentsInAllowedLevels.length,
        };
      }

      // Otros roles no tienen acceso
      return {
        success: true,
        hasAccess: false,
        reason: 'Rol de usuario no permitido',
        userRole: user.role,
        educationalLevel: null,
      };

    } catch (error) {
      throw new HttpException(
        'Error al verificar acceso a TypeQuest',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('levels')
  @ApiOperation({ summary: 'Get educational levels and their TypeQuest access status' })
  @ApiResponse({ status: 200, description: 'Educational levels retrieved' })
  async getEducationalLevels() {
    try {
      const levels = await this.educationalLevelRepository.find({
        order: { code: 'ASC' },
      });

      const allowedCodes = ['PRIMARIA', 'SECUNDARIA'];

      return {
        success: true,
        data: levels.map(level => ({
          id: level.id,
          name: level.name,
          code: level.code,
          description: level.description,
          hasTypeQuestAccess: allowedCodes.includes(level.code),
        })),
        accessPolicy: {
          allowedLevels: ['PRIMARIA', 'SECUNDARIA'],
          blockedLevels: ['INFANTIL'],
          description: 'TypeQuest está disponible únicamente para estudiantes de Educación Primaria y Secundaria Obligatoria',
        },
      };
    } catch (error) {
      throw new HttpException(
        'Error al obtener niveles educativos',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('protected')
  @UseGuards(EducationalLevelGuard)
  @ApiOperation({ summary: 'Test endpoint with educational level protection' })
  @ApiResponse({ status: 200, description: 'Access granted' })
  @ApiResponse({ status: 403, description: 'Access denied - educational level not allowed' })
  async testProtectedEndpoint(@CurrentUser() user: User) {
    return {
      success: true,
      message: 'Acceso concedido a TypeQuest',
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
      timestamp: new Date().toISOString(),
    };
  }
}