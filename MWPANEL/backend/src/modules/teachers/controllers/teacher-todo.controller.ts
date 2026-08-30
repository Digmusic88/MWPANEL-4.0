import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { UserRole } from '../../users/entities/user.entity';
import { TaskType } from '../../tasks/entities/task.entity';
import { MarkTasksAsReviewedDto } from '../dto/mark-tasks-reviewed.dto';
import { Teacher } from '../entities/teacher.entity';
import {
  TeacherTodoService,
  TeacherTodoSummary,
  TodoFilters,
} from '../services/teacher-todo.service';

@ApiTags('Teacher TODO Dashboard')
@ApiBearerAuth()
@Controller('teachers/todo')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TEACHER, UserRole.ADMIN)
export class TeacherTodoController {
  constructor(
    private readonly teacherTodoService: TeacherTodoService,
    @InjectRepository(Teacher)
    private readonly teacherRepository: Repository<Teacher>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Obtener tareas pendientes reales del profesor' })
  @ApiQuery({ name: 'courseId', required: false })
  @ApiQuery({ name: 'taskType', required: false, enum: TaskType })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'to_grade', 'graded', 'overdue'] })
  @ApiQuery({ name: 'priority', required: false, enum: ['urgent', 'high', 'medium', 'low'] })
  @ApiQuery({ name: 'urgentOnly', required: false, type: Boolean })
  @ApiQuery({ name: 'impersonate', required: false, description: 'ID de profesor; solo administradores' })
  async getTeacherTodo(
    @Request() req: any,
    @Query('courseId') courseId?: string,
    @Query('taskType') taskType?: TaskType,
    @Query('status') status?: TodoFilters['status'],
    @Query('priority') priority?: TodoFilters['priority'],
    @Query('urgentOnly') urgentOnly?: string,
    @Query('impersonate') impersonate?: string,
  ): Promise<TeacherTodoSummary> {
    const teacherId = await this.resolveTeacherId(req.user, impersonate);
    return this.teacherTodoService.getTeacherTodo(teacherId, {
      courseId,
      taskType,
      status,
      priority,
      showUrgentOnly: urgentOnly === 'true',
    });
  }

  @Get('quick-stats')
  @ApiOperation({ summary: 'Obtener contadores de tareas pendientes del profesor' })
  async getQuickStats(
    @Request() req: any,
    @Query('impersonate') impersonate?: string,
  ): Promise<{ totalPending: number; urgentCount: number; overdueCount: number }> {
    const teacherId = await this.resolveTeacherId(req.user, impersonate);
    return this.teacherTodoService.getQuickStats(teacherId);
  }

  @Patch('mark-reviewed')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marcar tareas propias como revisadas' })
  async markTasksAsReviewed(
    @Request() req: any,
    @Body() dto: MarkTasksAsReviewedDto,
    @Query('impersonate') impersonate?: string,
  ): Promise<{ updated: number; message: string }> {
    if (!Array.isArray(dto.taskIds) || dto.taskIds.length === 0) {
      throw new BadRequestException('Se requiere un array de taskIds válido');
    }
    const teacherId = await this.resolveTeacherId(req.user, impersonate);
    const result = await this.teacherTodoService.markTasksAsReviewed(teacherId, dto.taskIds);
    return {
      updated: result.updated,
      message: `${result.updated} tareas marcadas como revisadas`,
    };
  }

  @Get('courses')
  @ApiOperation({ summary: 'Obtener cursos del profesor en el curso académico vigente' })
  async getTeacherCourses(
    @Request() req: any,
    @Query('impersonate') impersonate?: string,
  ): Promise<Array<{ id: string; name: string }>> {
    const teacherId = await this.resolveTeacherId(req.user, impersonate);
    return this.teacherTodoService.getTeacherCourses(teacherId);
  }

  private async resolveTeacherId(user: any, impersonate?: string): Promise<string> {
    const isAdmin = user?.role === UserRole.ADMIN;
    if (impersonate && !isAdmin) {
      throw new BadRequestException('Solo un administrador puede seleccionar otro profesor');
    }

    const teacher = impersonate
      ? await this.teacherRepository.findOne({ where: { id: impersonate } })
      : await this.teacherRepository.findOne({
          where: { user: { id: user?.sub ?? user?.id } },
        });

    if (!teacher) throw new BadRequestException('Profesor no válido');
    return teacher.id;
  }
}
