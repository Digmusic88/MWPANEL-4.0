import { 
  Controller, 
  Post, 
  Body, 
  Get,
  Query,
  UseGuards,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { TypeQuestProfileService } from '../services/typequest-profile.service';
import { StudentsService } from '../../students/students.service';
import { CreateProfileDto } from '../dto/profile.dto';
import { AgeGroup } from '../entities/typequest-profile.entity';

interface SyncStudentDto {
  operation: 'CREATE' | 'UPDATE' | 'DELETE';
  studentData: {
    id: string;
    email: string;
    fullName: string;
    dateOfBirth?: Date;
    educationalStage: string;
    classGroupIds?: string[];
  };
}

@ApiTags('TypeQuest Sync')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('typequest/sync')
export class TypeQuestSyncController {
  private readonly logger = new Logger(TypeQuestSyncController.name);

  constructor(
    private readonly profileService: TypeQuestProfileService,
    private readonly studentsService: StudentsService,
  ) {}

  @Post('student')
  @ApiOperation({ summary: 'Sync student data from MW Panel to TypeQuest' })
  @ApiResponse({ status: 200, description: 'Student synced successfully' })
  @ApiResponse({ status: 400, description: 'Invalid student data or stage' })
  async syncStudent(@Body() syncData: SyncStudentDto) {
    const { operation, studentData } = syncData;
    
    try {
      // Validar etapa educativa - solo Primaria y Secundaria
      if (!['Primaria', 'Secundaria'].includes(studentData.educationalStage)) {
        this.logger.log(`Skipping sync for student ${studentData.id}: Invalid educational stage ${studentData.educationalStage}`);
        return { 
          success: true, 
          skipped: true, 
          reason: 'Etapa educativa no válida para TypeQuest',
          stage: studentData.educationalStage
        };
      }

      this.logger.log(`Processing ${operation} operation for student ${studentData.id} (${studentData.educationalStage})`);

      switch (operation) {
        case 'CREATE':
          await this.createTypeQuestProfile(studentData);
          break;
        case 'UPDATE':
          await this.updateTypeQuestProfile(studentData);
          break;
        case 'DELETE':
          await this.deleteTypeQuestProfile(studentData.id);
          break;
        default:
          throw new HttpException(`Invalid operation: ${operation}`, HttpStatus.BAD_REQUEST);
      }

      this.logger.log(`Successfully processed ${operation} for student ${studentData.id}`);
      
      return { 
        success: true, 
        operation, 
        studentId: studentData.id,
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error(`Error processing ${operation} for student ${studentData.id}:`, error);
      throw new HttpException(
        `Error en sincronización: ${error.message}`, 
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('migrate-students')
  @ApiOperation({ summary: 'Initial migration of existing students from MW Panel to TypeQuest' })
  @ApiResponse({ status: 200, description: 'Migration completed successfully' })
  async migrateExistingStudents(@Query('dryRun') dryRun: string = 'false') {
    const isDryRun = dryRun.toLowerCase() === 'true';
    
    try {
      this.logger.log(`Starting ${isDryRun ? 'DRY RUN' : 'LIVE'} migration of existing students...`);
      
      // Obtener todos los estudiantes de Primaria y Secundaria
      const students = await this.studentsService.findByEducationalStages(['Primaria', 'Secundaria']);
      
      const results = {
        total: students.length,
        migrated: 0,
        skipped: 0,
        errors: 0,
        details: [] as any[]
      };

      for (const student of students) {
        try {
          // Verificar si ya existe en TypeQuest
          const existingProfile = await this.profileService.findByUserId(student.user.id);
          
          if (existingProfile) {
            results.skipped++;
            results.details.push({
              studentId: student.id,
              email: student.user.email,
              status: 'skipped',
              reason: 'Ya existe en TypeQuest'
            });
            continue;
          }

          if (!isDryRun) {
            // Crear perfil TypeQuest
            const fullName = student.user.profile ? 
              `${student.user.profile.firstName} ${student.user.profile.lastName}` : 
              student.user.email.split('@')[0];

            await this.createTypeQuestProfile({
              id: student.user.id,
              email: student.user.email,
              fullName,
              dateOfBirth: student.user.profile?.dateOfBirth || student.birthDate,
              educationalStage: student.educationalLevel?.name || 'Primaria',
              classGroupIds: student.classGroups?.map(cg => cg.id) || []
            });
          }

          results.migrated++;
          results.details.push({
            studentId: student.id,
            email: student.user.email,
            educationalStage: student.educationalLevel?.name,
            status: isDryRun ? 'would_migrate' : 'migrated'
          });

        } catch (error) {
          results.errors++;
          results.details.push({
            studentId: student.id,
            email: student.user?.email || 'Unknown',
            status: 'error',
            error: error.message
          });
          this.logger.error(`Error migrating student ${student.id}:`, error);
        }
      }

      this.logger.log(`Migration ${isDryRun ? 'simulation' : ''} completed: ${results.migrated} migrated, ${results.skipped} skipped, ${results.errors} errors`);
      
      return {
        success: true,
        dryRun: isDryRun,
        results,
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error('Error during migration:', error);
      throw new HttpException(
        `Error en migración: ${error.message}`, 
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('sync-status')
  @ApiOperation({ summary: 'Get synchronization status and statistics' })
  async getSyncStatus() {
    try {
      // Obtener estadísticas de estudiantes
      const allStudents = await this.studentsService.findAll();
      const eligibleStudents = await this.studentsService.findByEducationalStages(['Primaria', 'Secundaria']);
      
      // Obtener perfiles TypeQuest existentes
      const typeQuestProfiles = await this.profileService.findAll();
      
      const stats = {
        mwPanel: {
          totalStudents: allStudents.length,
          eligibleStudents: eligibleStudents.length,
          infantilStudents: allStudents.filter(s => 
            s.educationalLevel?.name === 'Infantil').length,
          primariaStudents: allStudents.filter(s => 
            s.educationalLevel?.name === 'Primaria').length,
          secundariaStudents: allStudents.filter(s => 
            s.educationalLevel?.name === 'Secundaria').length,
        },
        typeQuest: {
          totalProfiles: typeQuestProfiles.length,
          activeProfiles: typeQuestProfiles.filter(p => p.lastPlayedAt && 
            new Date(p.lastPlayedAt) > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)).length, // Last 7 days
        },
        sync: {
          syncedPercentage: eligibleStudents.length > 0 ? 
            Math.round((typeQuestProfiles.length / eligibleStudents.length) * 100) : 0,
          pendingMigration: Math.max(0, eligibleStudents.length - typeQuestProfiles.length),
        }
      };

      return {
        success: true,
        stats,
        lastChecked: new Date().toISOString()
      };

    } catch (error) {
      this.logger.error('Error getting sync status:', error);
      throw new HttpException(
        `Error obteniendo estado: ${error.message}`, 
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  // Private helper methods
  private async createTypeQuestProfile(studentData: any): Promise<void> {
    // Determinar age group basado en etapa educativa
    let ageGroup: AgeGroup = 'explorer';
    if (studentData.educationalStage === 'Primaria') {
      ageGroup = studentData.dateOfBirth ? 
        this.determineAgeGroupFromBirthDate(studentData.dateOfBirth) : 'explorer';
    } else if (studentData.educationalStage === 'Secundaria') {
      ageGroup = 'master';
    }

    const profileData: CreateProfileDto = {
      ageGroup,
      preferredLanguage: 'es',
      avatarConfig: {
        base: 'default',
        hair: 'default',
        clothes: 'default',
        accessories: [],
        colors: {
          skin: '#fdbcb4',
          hair: '#8b4513',
          clothes: '#4169e1'
        }
      }
    };

    await this.profileService.create(studentData.id, profileData);
  }

  private async updateTypeQuestProfile(studentData: any): Promise<void> {
    // Solo actualizar campos que pueden cambiar, no el progreso del juego
    const existingProfile = await this.profileService.findByUserId(studentData.id);
    if (existingProfile) {
      // TypeQuest profiles mantienen su progreso, solo actualizamos metadatos si es necesario
      this.logger.log(`Profile for student ${studentData.id} exists, no update needed`);
    }
  }

  private async deleteTypeQuestProfile(studentId: string): Promise<void> {
    // En lugar de eliminar completamente, solo logging por ahora
    this.logger.log(`Student ${studentId} marked for deletion - profile will remain for data integrity`);
  }

  private determineAgeGroupFromBirthDate(dateOfBirth: Date): AgeGroup {
    const age = new Date().getFullYear() - new Date(dateOfBirth).getFullYear();
    
    if (age <= 8) return 'starter';
    if (age <= 11) return 'explorer';
    return 'master';
  }
}