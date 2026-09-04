import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, Request, Res, Query, HttpStatus, Logger, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { StudentsService } from './students.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { CredentialsPDFService } from '../users/services/credentials-pdf.service';
import { RecentActivityService } from './services/recent-activity.service';
import { RecentActivityItemDto } from './dto/recent-activity.dto';
import { SecretariaFichaService } from './secretaria-ficha/secretaria-ficha.service';
import { StudentDashboardService } from './services/student-dashboard.service';
import { TeacherAccessService } from '../../common/teacher-access/teacher-access.service';
import { FamilyAccessService } from '../../common/family-access/family-access.service';

@ApiTags('Estudiantes')
@Controller('students')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StudentsController {
  private readonly logger = new Logger(StudentsController.name);

  constructor(
    private readonly studentsService: StudentsService,
    private readonly credentialsPDFService: CredentialsPDFService,
    private readonly recentActivityService: RecentActivityService,
    private readonly secretariaFichaService: SecretariaFichaService,
    private readonly studentDashboardService: StudentDashboardService,
    private readonly teacherAccess: TeacherAccessService,
    private readonly familyAccess: FamilyAccessService,
  ) {}

  private userId(user: any): string {
    return user?.sub || user?.userId || user?.id;
  }

  private async assertStudentAccess(user: any, studentId: string): Promise<void> {
    if (user?.role === UserRole.ADMIN) return;
    let allowed = false;
    if (user?.role === UserRole.TEACHER) {
      allowed = await this.teacherAccess.canTeacherAccessStudent(this.userId(user), studentId);
    } else if (user?.role === UserRole.STUDENT) {
      allowed = user?.studentId === studentId;
    } else if (user?.role === UserRole.FAMILY) {
      allowed = await this.familyAccess.canFamilyAccessStudent(this.userId(user), studentId);
    }
    if (!allowed) throw new ForbiddenException('No tienes acceso a este alumno');
  }

  @Get(':id/secretaria-ficha')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Ficha del alumno gestionada en Secretaría (solo lectura)' })
  async getSecretariaFicha(@Param('id') id: string, @Res() res: Response) {
    const result = await this.secretariaFichaService.fetchFicha(id);
    if (result.kind === 'none') return res.status(HttpStatus.NO_CONTENT).send();
    if (result.kind === 'error') return res.status(HttpStatus.BAD_GATEWAY).json({ message: result.message });
    return res.status(HttpStatus.OK).json(result.ficha);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Obtener todos los estudiantes (solo administración)' })
  @ApiResponse({ status: 200, description: 'Lista de estudiantes' })
  findAll() {
    return this.studentsService.findAll(false);
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Obtener mi perfil de estudiante' })
  @ApiResponse({ status: 200, description: 'Datos del estudiante actual' })
  getMyProfile(@Request() req: any) {
    return this.studentsService.findByUserId(req.user.id);
  }

  @Get('me/statistics')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Obtener mis estadísticas académicas' })
  @ApiResponse({ status: 200, description: 'Estadísticas del estudiante actual' })
  getMyStatistics(@Request() req: any) {
    return this.studentsService.getStudentStatistics(req.user.id);
  }

  @Get('my-students')
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Obtener estudiantes asignados al profesor actual' })
  @ApiResponse({ status: 200, description: 'Lista de estudiantes del profesor' })
  getMyStudents(@Request() req: any) {
    if (req.user?.role === UserRole.ADMIN) return this.studentsService.findAll(false);
    return this.teacherAccess
      .getAccessibleStudentIds(this.userId(req.user))
      .then((ids) => this.studentsService.findByIds(ids));
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Crear nuevo estudiante' })
  @ApiResponse({ status: 201, description: 'Estudiante creado exitosamente' })
  create(@Body() createStudentDto: any) {
    return this.studentsService.create(createStudentDto);
  }

  @Patch('me/password')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Cambiar mi contraseña' })
  @ApiResponse({ status: 200, description: 'Contraseña actualizada exitosamente' })
  changeMyPassword(@Request() req: any, @Body() changePasswordDto: any) {
    return this.studentsService.changePassword(req.user.id, changePasswordDto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Actualizar estudiante' })
  @ApiResponse({ status: 200, description: 'Estudiante actualizado exitosamente' })
  async update(@Param('id') id: string, @Body() updateStudentDto: any, @Request() req: any) {
    await this.assertStudentAccess(req.user, id);
    return this.studentsService.update(id, updateStudentDto);
  }

  @Delete(':id/photo')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Eliminar foto de perfil del estudiante' })
  @ApiResponse({ status: 200, description: 'Foto de perfil eliminada exitosamente' })
  async removePhoto(@Param('id') id: string, @Request() req: any) {
    await this.assertStudentAccess(req.user, id);
    await this.studentsService.removePhoto(id);
    return {
      success: true,
      message: 'Foto de perfil eliminada exitosamente'
    };
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Eliminar estudiante' })
  @ApiResponse({ status: 200, description: 'Estudiante eliminado exitosamente' })
  remove(@Param('id') id: string) {
    return this.studentsService.remove(id);
  }

  @Patch(':id/deactivate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Desactivar estudiante y sus familias' })
  @ApiResponse({ status: 200, description: 'Estudiante y familias desactivados exitosamente' })
  async deactivateStudentAndFamilies(@Param('id') id: string) {
    const result = await this.studentsService.deactivateStudentAndFamilies(id);
    return {
      success: true,
      message: `Estudiante desactivado exitosamente. ${result.deactivatedFamilies} familias desactivadas (${result.deactivatedFamilyContacts} contactos).`,
      data: {
        studentId: result.student.id,
        studentName: `${result.student.user.profile.firstName} ${result.student.user.profile.lastName}`,
        deactivatedFamilies: result.deactivatedFamilies,
        deactivatedFamilyContacts: result.deactivatedFamilyContacts
      }
    };
  }

  @Patch(':id/reactivate')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Reactivar estudiante y sus familias' })
  @ApiResponse({ status: 200, description: 'Estudiante y familias reactivados exitosamente' })
  async reactivateStudentAndFamilies(@Param('id') id: string) {
    const result = await this.studentsService.reactivateStudentAndFamilies(id);
    return {
      success: true,
      message: `Estudiante reactivado exitosamente. ${result.reactivatedFamilies} familias reactivadas (${result.reactivatedFamilyContacts} contactos).`,
      data: {
        studentId: result.student.id,
        studentName: `${result.student.user.profile.firstName} ${result.student.user.profile.lastName}`,
        reactivatedFamilies: result.reactivatedFamilies,
        reactivatedFamilyContacts: result.reactivatedFamilyContacts
      }
    };
  }

  @Get('credentials/download')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Generar y descargar PDF con credenciales de estudiantes' })
  @ApiResponse({ 
    status: 200, 
    description: 'PDF con credenciales generado exitosamente',
    headers: {
      'Content-Type': { description: 'application/pdf' },
      'Content-Disposition': { description: 'attachment; filename="credenciales_estudiantes.pdf"' }
    }
  })
  async downloadStudentsCredentials(
    @Res() res: Response,
    @Query('includeInactive') includeInactive?: string
  ) {
    try {
      const includeInactiveUsers = false;
      
      const result = await this.credentialsPDFService.generateCredentialsPDF({
        role: UserRole.STUDENT,
        includeInactiveUsers
      });

      // Configurar headers para descarga del PDF
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
      res.setHeader('Content-Length', result.size);

      // Enviar el archivo
      res.sendFile(result.filePath, (error) => {
        if (error) {
          console.error('Error sending PDF file:', error);
          if (!res.headersSent) {
            res.status(500).json({ message: 'Error al enviar el archivo PDF' });
          }
        } else {
          // Limpiar archivo después de enviarlo (opcional)
          setTimeout(() => {
            try {
              require('fs').unlinkSync(result.filePath);
            } catch (cleanupError) {
              console.warn('Could not clean up PDF file:', cleanupError);
            }
          }, 5000);
        }
      });
    } catch (error) {
      console.error('Error generating students credentials PDF:', error);
      if (!res.headersSent) {
        res.status(500).json({ 
          message: 'Error al generar PDF de credenciales',
          error: error.message 
        });
      }
    }
  }

  // Endpoint para actividad reciente real del sistema
  @Get('admin/recent-activity')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Obtener actividad reciente real del sistema' })
  @ApiResponse({ 
    status: 200, 
    description: 'Lista de actividades recientes reales',
    type: [RecentActivityItemDto]
  })
  async getRecentActivity(@Query('limit') limit?: string): Promise<RecentActivityItemDto[]> {
    const limitNumber = limit ? parseInt(limit, 10) : 20;
    return this.recentActivityService.getRecentActivity(limitNumber);
  }

  @Get('dashboard/overview')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Resumen unificado del dashboard del alumno' })
  @ApiResponse({ status: 200, description: 'KPIs, asignaturas y avisos del alumno actual' })
  getDashboardOverview(@Request() req: any) {
    const userId = req.user?.sub || req.user?.userId || req.user?.id;
    return this.studentDashboardService.getOverview(userId);
  }

  // ===== PARAMETERIZED ROUTES (MUST BE LAST) =====

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  @ApiOperation({ summary: 'Obtener estudiante por ID' })
  @ApiResponse({ status: 200, description: 'Datos del estudiante' })
  async findOne(@Param('id') id: string, @Request() req: any) {
    await this.assertStudentAccess(req.user, id);
    return this.studentsService.findOne(id);
  }
}
