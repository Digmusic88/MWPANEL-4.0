import { Controller, Get, Param, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { SubjectTasksService } from '../services/subject-tasks.service';

@Controller('subject-tasks/family')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.FAMILY)
export class SubjectTasksFamilyController {
  constructor(private readonly service: SubjectTasksService) {}

  @Get(':studentId/subjects')
  getSubjects(@Request() req: any, @Param('studentId') studentId: string) {
    return this.service.getFamilySubjects(studentId, req.user.sub || req.user.id);
  }

  @Get(':studentId/:subjectAssignmentId/history')
  getHistory(
    @Request() req: any,
    @Param('studentId') studentId: string,
    @Param('subjectAssignmentId') subjectAssignmentId: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ) {
    return this.service.getFamilyHistory(studentId, subjectAssignmentId, req.user.sub || req.user.id, startDate, endDate);
  }
}
