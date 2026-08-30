import { Controller, Get, Post, Param, Query, Body, Request, UseGuards, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { SubjectTasksService } from '../services/subject-tasks.service';
import { SaveSubjectTaskDayDto } from '../dto/subject-task.dto';

@Controller('subject-tasks')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.TEACHER)
export class SubjectTasksController {
  constructor(
    private readonly service: SubjectTasksService,
    @InjectRepository(SubjectAssignment) private readonly assignmentRepo: Repository<SubjectAssignment>,
  ) {}

  /** RGPD: un profesor solo opera sobre asignaciones de las que es titular (mismo criterio que gradebook-structure). */
  private async assertOwnsAssignment(user: any, subjectAssignmentId: string): Promise<void> {
    const assignment = await this.assignmentRepo.findOne({ where: { id: subjectAssignmentId, teacherId: user.teacherId } as any });
    if (!assignment) throw new ForbiddenException('No tienes acceso a esta asignación de materia');
  }

  @Get(':subjectAssignmentId/day')
  async getDay(@Request() req, @Param('subjectAssignmentId') subjectAssignmentId: string, @Query('date') date: string) {
    await this.assertOwnsAssignment(req.user, subjectAssignmentId);
    return this.service.getDay(subjectAssignmentId, date);
  }

  @Post(':subjectAssignmentId/save')
  async saveDay(@Request() req, @Param('subjectAssignmentId') subjectAssignmentId: string, @Body() dto: SaveSubjectTaskDayDto) {
    await this.assertOwnsAssignment(req.user, subjectAssignmentId);
    await this.service.saveDay(subjectAssignmentId, dto);
    return { success: true };
  }
}
