import { Controller, Get, Put, Body, Param, Request, UseGuards, ForbiddenException } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { TeacherAccessService } from '../../../common/teacher-access/teacher-access.service';
import { StudentCustomFieldValueService } from '../services/student-custom-field-value.service';
import { UpsertFieldValuesDto } from '../dto/student-custom-field-value.dto';

@Controller('student-custom-fields')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StudentCustomFieldValueController {
  constructor(
    private readonly service: StudentCustomFieldValueService,
    private readonly teacherAccess: TeacherAccessService,
  ) {}

  @Get('student/:studentId') @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async listForStudent(@Request() req: any, @Param('studentId') studentId: string) {
    if (req.user.role === UserRole.TEACHER && !(await this.teacherAccess.canTeacherAccessStudent(req.user.id, studentId))) {
      throw new ForbiddenException('Sin acceso a este alumno');
    }
    return this.service.listForStudent(studentId);
  }

  @Put('student/:studentId/values') @Roles(UserRole.ADMIN)
  upsertValues(@Request() req: any, @Param('studentId') studentId: string, @Body() dto: UpsertFieldValuesDto) {
    return this.service.upsertValues(studentId, dto.values, req.user.id);
  }

  @Get('class-group/:classGroupId') @Roles(UserRole.ADMIN)
  listForClassGroup(@Param('classGroupId') classGroupId: string) {
    return this.service.listForClassGroup(classGroupId);
  }
}
