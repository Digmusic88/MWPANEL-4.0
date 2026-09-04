import { 
  Controller, 
  Get, 
  Post, 
  Patch, 
  Delete,
  Body, 
  Param, 
  Query,
  UseGuards,
  Request,
  HttpException,
  HttpStatus 
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EducationalLevelGuard } from './guards/educational-level.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TypeQuestService } from './typequest.service';
import { TypeQuestProfileService } from './services/typequest-profile.service';
import { TypeQuestSessionService } from './services/typequest-session.service';
import { TypeQuestStatsService } from './services/typequest-stats.service';
import { FamiliesService } from '../families/families.service';
import { User } from '../users/entities/user.entity';
import { Student } from '../students/entities/student.entity';
import { CreateProfileDto, UpdateProfileDto } from './dto/profile.dto';
import { StartSessionDto, UpdateSessionDto, EndSessionDto } from './dto/session.dto';

@ApiTags('TypeQuest')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('typequest')
export class TypeQuestController {
  constructor(
    private readonly typeQuestService: TypeQuestService,
    private readonly profileService: TypeQuestProfileService,
    private readonly sessionService: TypeQuestSessionService,
    private readonly statsService: TypeQuestStatsService,
    private readonly familiesService: FamiliesService,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
  ) {}

  // Profile Management
  @Get('profile')
  @ApiOperation({ summary: 'Get current user TypeQuest profile' })
  @ApiResponse({ status: 200, description: 'Profile retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Profile not found' })
  async getProfile(@CurrentUser() user: User) {
    const profile = await this.profileService.findByUserId(user.id);
    if (!profile) {
      throw new HttpException('Profile not found', HttpStatus.NOT_FOUND);
    }
    return { success: true, data: profile };
  }

  @Post('profile/initialize')
  @ApiOperation({ summary: 'Initialize TypeQuest profile for user' })
  @ApiResponse({ status: 201, description: 'Profile created successfully' })
  async initializeProfile(
    @CurrentUser() user: User,
    @Body() createProfileDto: CreateProfileDto
  ) {
    const profile = await this.profileService.create(user.id, createProfileDto);
    return { success: true, data: profile };
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update TypeQuest profile' })
  @ApiResponse({ status: 200, description: 'Profile updated successfully' })
  async updateProfile(
    @CurrentUser() user: User,
    @Body() updateProfileDto: UpdateProfileDto
  ) {
    const profile = await this.profileService.update(user.id, updateProfileDto);
    return { success: true, data: profile };
  }

  // Session Management
  @Post('sessions/start')
  @ApiOperation({ summary: 'Start a new typing session' })
  @ApiResponse({ status: 201, description: 'Session started successfully' })
  async startSession(
    @CurrentUser() user: User,
    @Body() startSessionDto: StartSessionDto
  ) {
    // Check if user can play (time limit)
    const canPlay = await this.statsService.canUserPlay(user.id);
    if (!canPlay) {
      throw new HttpException(
        'Límite de tiempo diario alcanzado. Vuelve mañana para continuar jugando.', 
        HttpStatus.FORBIDDEN
      );
    }

    const session = await this.sessionService.startSession(user.id, startSessionDto);
    return { success: true, data: session };
  }

  @Patch('sessions/:sessionId')
  @ApiOperation({ summary: 'Update ongoing session' })
  @ApiResponse({ status: 200, description: 'Session updated successfully' })
  async updateSession(
    @CurrentUser() user: User,
    @Param('sessionId') sessionId: string,
    @Body() updateSessionDto: UpdateSessionDto
  ) {
    const session = await this.sessionService.updateSession(
      sessionId, 
      user.id, 
      updateSessionDto
    );
    return { success: true, data: session };
  }

  @Post('sessions/:sessionId/end')
  @ApiOperation({ summary: 'End a typing session' })
  @ApiResponse({ status: 200, description: 'Session ended successfully' })
  async endSession(
    @CurrentUser() user: User,
    @Param('sessionId') sessionId: string,
    @Body() endSessionDto: EndSessionDto
  ) {
    const result = await this.sessionService.endSession(
      sessionId, 
      user.id, 
      endSessionDto
    );
    return { success: true, data: result };
  }

  @Get('sessions/history')
  @ApiOperation({ summary: 'Get user session history' })
  @ApiResponse({ status: 200, description: 'Session history retrieved successfully' })
  async getSessionHistory(
    @CurrentUser() user: User,
    @Query('limit') limit: number = 10,
    @Query('offset') offset: number = 0
  ) {
    const sessions = await this.sessionService.getUserSessions(
      user.id, 
      limit, 
      offset
    );
    return { success: true, data: sessions };
  }

  // Time Management  
  @Get('time/test')
  @ApiOperation({ summary: 'Test endpoint to verify controller is working' })
  async getTimeTest(@CurrentUser() user: User) {
    return { 
      success: true, 
      message: 'TypeQuest controller is working!',
      user: user.email,
      timestamp: new Date().toISOString()
    };
  }

  // SOLUCIÓN TEMPORAL: Access check como time endpoint
  @Get('time/access')
  @ApiOperation({ summary: 'Check TypeQuest access' })
  async getTimeAccess(@CurrentUser() user: User) {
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
        // TODO: Implement student educational level check
        return {
          success: true,
          hasAccess: true,
          reason: 'Estudiante permitido (temporalmente)',
          userRole: user.role,
          educationalLevel: null,
        };
      }

      // Para familias, verificar si tienen hijos en niveles permitidos
      if (user.role === 'family') {
        try {
          // Usar FamiliesService para obtener los hijos de la familia
          const children = await this.familiesService.getMyChildren(user.id);

          if (children.length === 0) {
            return {
              success: true,
              hasAccess: false,
              reason: 'No se encontraron hijos asociados a esta familia',
              userRole: user.role,
              educationalLevel: null,
              childrenInAllowedLevels: 0,
            };
          }

          // Verificar si algún hijo está en niveles permitidos (Primaria/Secundaria)
          const allowedLevels = ['Primaria', 'Secundaria'];
          const childrenInAllowedLevels = children.filter(child => {
            return allowedLevels.includes(child.educationalLevel?.name);
          });

          if (childrenInAllowedLevels.length > 0) {
            return {
              success: true,
              hasAccess: true,
              reason: `Familia con ${childrenInAllowedLevels.length} hijos en niveles permitidos`,
              userRole: user.role,
              educationalLevel: childrenInAllowedLevels.map(child => child.educationalLevel?.name).join(', '),
              childrenInAllowedLevels: childrenInAllowedLevels.length,
            };
          } else {
            return {
              success: true,
              hasAccess: false,
              reason: 'Ningún hijo está en niveles educativos permitidos (Primaria/Secundaria)',
              userRole: user.role,
              educationalLevel: children.map(child => child.educationalLevel?.name || 'Sin asignar').join(', '),
              childrenInAllowedLevels: 0,
            };
          }
        } catch (error) {
          console.error('Error checking family access:', error);
          return {
            success: true,
            hasAccess: false,
            reason: 'Error al verificar acceso familiar',
            userRole: user.role,
            educationalLevel: null,
            childrenInAllowedLevels: 0,
          };
        }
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
      console.error('Error in access check:', error);
      throw new HttpException(
        'Error al verificar acceso a TypeQuest',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  @Get('time/remaining')
  @ApiOperation({ summary: 'Get remaining play time for today' })
  @ApiResponse({ status: 200, description: 'Remaining time retrieved successfully' })
  async getRemainingTime(@CurrentUser() user: User) {
    try {
      const timeData = await this.statsService.getRemainingTime(user.id);
      const response = { success: true, data: timeData };
      return response;
    } catch (error) {
      console.error('❌❌❌ ERROR IN getRemainingTime CONTROLLER:', error);
      throw error;
    }
  }

  // Statistics
  @Get('stats/daily')
  @ApiOperation({ summary: 'Get daily statistics' })
  @ApiResponse({ status: 200, description: 'Daily stats retrieved successfully' })
  async getDailyStats(
    @CurrentUser() user: User,
    @Query('date') date?: string
  ) {
    const stats = await this.statsService.getDailyStats(user.id, date);
    return { success: true, data: stats };
  }

  @Get('stats/weekly')
  @ApiOperation({ summary: 'Get weekly statistics' })
  @ApiResponse({ status: 200, description: 'Weekly stats retrieved successfully' })
  async getWeeklyStats(
    @CurrentUser() user: User,
    @Query('weekStart') weekStart?: string
  ) {
    const stats = await this.statsService.getWeeklyStats(user.id, weekStart);
    return { success: true, data: stats };
  }

  @Get('stats/progress')
  @ApiOperation({ summary: 'Get progress statistics' })
  @ApiResponse({ status: 200, description: 'Progress stats retrieved successfully' })
  async getProgressStats(
    @CurrentUser() user: User,
    @Query('timeframe') timeframe: 'week' | 'month' | 'year' = 'month'
  ) {
    const stats = await this.statsService.getProgressStats(user.id, timeframe);
    return { success: true, data: stats };
  }

  // Dashboard Integration (for MW Panel)
  @Get('dashboard/widget')
  @ApiOperation({ summary: 'Get TypeQuest widget data for MW Panel dashboard' })
  @ApiResponse({ status: 200, description: 'Widget data retrieved successfully' })
  async getDashboardWidget(@CurrentUser() user: User) {
    const widgetData = await this.typeQuestService.getDashboardWidget(user);
    return { success: true, data: widgetData };
  }

  // Teacher/Admin endpoints for reports
  @Get('reports/class/:classGroupId')
  @ApiOperation({ summary: 'Get class TypeQuest report' })
  @ApiResponse({ status: 200, description: 'Class report retrieved successfully' })
  async getClassReport(
    @CurrentUser() user: User,
    @Param('classGroupId') classGroupId: string,
    @Query('timeframe') timeframe: 'week' | 'month' = 'week'
  ) {
    // TODO: Add role check for teacher/admin
    const report = await this.typeQuestService.getClassReport(classGroupId, timeframe);
    return { success: true, data: report };
  }

  @Get('reports/student/:studentId')
  @ApiOperation({ summary: 'Get student TypeQuest report' })
  @ApiResponse({ status: 200, description: 'Student report retrieved successfully' })
  async getStudentReport(
    @CurrentUser() user: User,
    @Param('studentId') studentId: string,
    @Query('timeframe') timeframe: 'week' | 'month' = 'week'
  ) {
    // TODO: Add role check for teacher/admin/family
    const report = await this.typeQuestService.getStudentReport(studentId, timeframe);
    return { success: true, data: report };
  }

  @Get('reports/family')
  @ApiOperation({ summary: 'Get family TypeQuest reports' })
  @ApiResponse({ status: 200, description: 'Family reports retrieved successfully' })
  async getFamilyReports(
    @CurrentUser() user: User,
    @Query('timeframe') timeframe: 'week' | 'month' = 'week'
  ) {
    // TODO: Add role check for family
    const reports = await this.typeQuestService.getFamilyReports(user.id, timeframe);
    return { success: true, data: reports };
  }

  // Settings
  @Get('settings')
  @ApiOperation({ summary: 'Get TypeQuest settings' })
  @ApiResponse({ status: 200, description: 'Settings retrieved successfully' })
  async getSettings(@CurrentUser() user: User) {
    const settings = await this.typeQuestService.getUserSettings(user.id);
    return { success: true, data: settings };
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Update TypeQuest settings' })
  @ApiResponse({ status: 200, description: 'Settings updated successfully' })
  async updateSettings(
    @CurrentUser() user: User,
    @Body() settings: any
  ) {
    const updatedSettings = await this.typeQuestService.updateUserSettings(
      user.id, 
      settings
    );
    return { success: true, data: updatedSettings };
  }

  // Leaderboards
  @Get('leaderboards/students')
  @ApiOperation({ summary: 'Get all students with TypeQuest profiles for leaderboards' })
  @ApiResponse({ status: 200, description: 'Students with profiles retrieved successfully' })
  async getStudentsForLeaderboards(
    @CurrentUser() user: User,
    @Query('classId') classId?: string
  ) {
    try {
      // Get all students with TypeQuest profiles
      const studentsWithProfiles = await this.typeQuestService.getStudentsForLeaderboards(classId);
      
      return { 
        success: true, 
        data: studentsWithProfiles,
        count: studentsWithProfiles.length
      };
    } catch (error) {
      console.error('❌❌❌ ERROR IN getStudentsForLeaderboards:', error);
      throw new HttpException(
        'Error al obtener estudiantes para leaderboards',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  // TEST endpoint
  @Get('test-access')
  @ApiOperation({ summary: 'Test endpoint' })
  async testAccess() {
    return { success: true, message: 'Test endpoint working!' };
  }

  // Access Control (temporary fix)
  @Get('access/check')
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
        // For now, allow all students
        return {
          success: true,
          hasAccess: true,
          reason: 'Estudiante permitido (temporalmente)',
          userRole: user.role,
          educationalLevel: null,
        };
      }

      // Para familias, verificar si tienen hijos en niveles permitidos
      if (user.role === 'family') {
        try {
          // Usar FamiliesService para obtener los hijos de la familia
          const children = await this.familiesService.getMyChildren(user.id);

          if (children.length === 0) {
            return {
              success: true,
              hasAccess: false,
              reason: 'No se encontraron hijos asociados a esta familia',
              userRole: user.role,
              educationalLevel: null,
              childrenInAllowedLevels: 0,
            };
          }

          // Verificar si algún hijo está en niveles permitidos (Primaria/Secundaria)
          const allowedLevels = ['Primaria', 'Secundaria'];
          const childrenInAllowedLevels = children.filter(child => {
            return allowedLevels.includes(child.educationalLevel?.name);
          });

          if (childrenInAllowedLevels.length > 0) {
            return {
              success: true,
              hasAccess: true,
              reason: `Familia con ${childrenInAllowedLevels.length} hijos en niveles permitidos`,
              userRole: user.role,
              educationalLevel: childrenInAllowedLevels.map(child => child.educationalLevel?.name).join(', '),
              childrenInAllowedLevels: childrenInAllowedLevels.length,
            };
          } else {
            return {
              success: true,
              hasAccess: false,
              reason: 'Ningún hijo está en niveles educativos permitidos (Primaria/Secundaria)',
              userRole: user.role,
              educationalLevel: children.map(child => child.educationalLevel?.name || 'Sin asignar').join(', '),
              childrenInAllowedLevels: 0,
            };
          }
        } catch (error) {
          console.error('Error checking family access:', error);
          return {
            success: true,
            hasAccess: false,
            reason: 'Error al verificar acceso familiar',
            userRole: user.role,
            educationalLevel: null,
            childrenInAllowedLevels: 0,
          };
        }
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
      console.error('Error in access check:', error);
      throw new HttpException(
        'Error al verificar acceso a TypeQuest',
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }
}
