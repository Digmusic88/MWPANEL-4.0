import { 
  Controller, 
  Get, 
  Post, 
  Body, 
  Patch, 
  Param, 
  Delete, 
  UseGuards,
  HttpCode,
  HttpStatus,
  Request,
  Res,
  Query,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { TeachersService } from './teachers.service';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import { UpdateTeacherSettingsDto } from './dto/update-teacher-settings.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { CredentialsPDFService } from '../users/services/credentials-pdf.service';
import { TeacherSettingsService } from './services/teacher-settings.service';

@ApiTags('Profesores')
@Controller('teachers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TeachersController {
  constructor(
    private readonly teachersService: TeachersService,
    private readonly credentialsPDFService: CredentialsPDFService,
    private readonly teacherSettingsService: TeacherSettingsService,
  ) {}

  @Get('credentials/download')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Generar y descargar PDF con credenciales de profesores' })
  @ApiResponse({ 
    status: 200, 
    description: 'PDF con credenciales generado exitosamente',
    headers: {
      'Content-Type': { description: 'application/pdf' },
      'Content-Disposition': { description: 'attachment; filename="credenciales_profesores.pdf"' }
    }
  })
  async downloadTeachersCredentials(
    @Res() res: Response,
    @Query('includeInactive') includeInactive?: string
  ) {
    try {
      const includeInactiveUsers = false;
      
      const result = await this.credentialsPDFService.generateCredentialsPDF({
        role: UserRole.TEACHER,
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
      console.error('Error generating teachers credentials PDF:', error);
      if (!res.headersSent) {
        res.status(500).json({ 
          message: 'Error al generar PDF de credenciales',
          error: error.message 
        });
      }
    }
  }

  @Get('dashboard/overview')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener overview unificado del dashboard del profesor (KPIs, pendientes, evaluaciones recientes)' })
  @ApiResponse({ status: 200, description: 'Overview del dashboard del profesor' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  getOverview(@Request() req: any) {
    const userId = req.user?.sub || req.user?.userId || req.user?.id;
    return this.teachersService.getTeacherOverview(userId);
  }

  @Get('dashboard/my-dashboard')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener datos del dashboard del profesor actual' })
  @ApiResponse({ status: 200, description: 'Datos del dashboard del profesor' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  getMyDashboard(@Request() req: any) {
    const userId = req.user?.sub || req.user?.userId || req.user?.id;
    return this.teachersService.getTeacherDashboard(userId);
  }

  @Get('me')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener datos del profesor logueado' })
  @ApiResponse({ status: 200, description: 'Datos del profesor' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  async getMe(@Request() req: any) {
    const userId = req.user?.sub || req.user?.userId || req.user?.id;
    const [teacher, overview] = await Promise.all([
      this.teachersService.findByUserId(userId),
      this.teachersService.getTeacherOverview(userId),
    ]);

    const statistics = {
      ...overview.kpis,
      specialties: teacher.specialties || [],
      employeeNumber: teacher.employeeNumber,
      department: teacher.user?.profile?.department || null,
      position: teacher.user?.profile?.position || null,
      isActive: teacher.user?.isActive || false,
      lastActivity: teacher.user?.lastLoginAt || null
    };
    
    return {
      ...teacher,
      academicYear: overview.academicYear,
      statistics,
    };
  }

  @Get('me/settings')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener las preferencias/configuración del profesor logueado' })
  @ApiResponse({ status: 200, description: 'Preferencias del profesor (con valores por defecto si no ha guardado ninguna)' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  async getMySettings(@Request() req: any) {
    const userId = req.user?.sub || req.user?.userId || req.user?.id;
    const teacher = await this.teachersService.findByUserId(userId);
    return this.teacherSettingsService.getSettings(teacher.id);
  }

  @Patch('me/settings')
  @Roles(UserRole.TEACHER)
  @ApiOperation({ summary: 'Actualizar (merge parcial) las preferencias/configuración del profesor logueado' })
  @ApiResponse({ status: 200, description: 'Preferencias del profesor actualizadas' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  async updateMySettings(@Request() req: any, @Body() updateTeacherSettingsDto: UpdateTeacherSettingsDto) {
    const userId = req.user?.sub || req.user?.userId || req.user?.id;
    const teacher = await this.teachersService.findByUserId(userId);
    return this.teacherSettingsService.updateSettings(teacher.id, updateTeacherSettingsDto);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Crear un nuevo profesor' })
  @ApiResponse({ status: 201, description: 'Profesor creado exitosamente' })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 409, description: 'Email o número de empleado ya existe' })
  create(@Body() createTeacherDto: CreateTeacherDto) {
    return this.teachersService.create(createTeacherDto);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener todos los profesores' })
  @ApiResponse({ status: 200, description: 'Lista de profesores' })
  async findAll(@Request() req: any, @Query('includeInactive') includeInactive?: string) {
    if (req.user?.role === UserRole.TEACHER) {
      const userId = req.user?.sub || req.user?.userId || req.user?.id;
      return [await this.teachersService.findByUserId(userId)];
    }
    return this.teachersService.findAll(false);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Actualizar un profesor' })
  @ApiResponse({ status: 200, description: 'Profesor actualizado exitosamente' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  @ApiResponse({ status: 409, description: 'Email o número de empleado ya existe' })
  update(@Param('id') id: string, @Body() updateTeacherDto: UpdateTeacherDto) {
    return this.teachersService.update(id, updateTeacherDto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar un profesor (soft delete)' })
  @ApiResponse({ status: 204, description: 'Profesor eliminado exitosamente' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  remove(@Param('id') id: string) {
    return this.teachersService.remove(id);
  }

  @Get('by-user/:userId')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener un profesor por ID de usuario' })
  @ApiResponse({ status: 200, description: 'Datos del profesor' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  findByUserId(@Param('userId') userId: string, @Request() req: any) {
    const currentUserId = req.user?.sub || req.user?.userId || req.user?.id;
    if (req.user?.role === UserRole.TEACHER && userId !== currentUserId) {
      throw new ForbiddenException('No tienes acceso a este profesor');
    }
    return this.teachersService.findByUserId(userId);
  }

  // IMPORTANT: This parameterized route MUST be the last GET route
  // to avoid conflicts with specific routes like /teachers/todo
  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Obtener un profesor por ID' })
  @ApiResponse({ status: 200, description: 'Datos del profesor' })
  @ApiResponse({ status: 404, description: 'Profesor no encontrado' })
  async findOne(@Param('id') id: string, @Request() req: any) {
    if (req.user?.role === UserRole.TEACHER) {
      const currentUserId = req.user?.sub || req.user?.userId || req.user?.id;
      const currentTeacher = await this.teachersService.findByUserId(currentUserId);
      if (currentTeacher.id !== id) {
        throw new ForbiddenException('No tienes acceso a este profesor');
      }
      return currentTeacher;
    }
    return this.teachersService.findOne(id);
  }
}
