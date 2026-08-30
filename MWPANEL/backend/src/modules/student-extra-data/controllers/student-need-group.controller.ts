import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Request, UseGuards, ForbiddenException } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../users/entities/user.entity';
import { TeacherAccessService } from '../../../common/teacher-access/teacher-access.service';
import { StudentNeedGroupService } from '../services/student-need-group.service';
import { CreateNeedGroupDto, UpdateNeedGroupDto, AddNeedGroupMembersDto } from '../dto/student-need-group.dto';

@Controller('student-need-groups')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StudentNeedGroupController {
  constructor(
    private readonly service: StudentNeedGroupService,
    private readonly teacherAccess: TeacherAccessService,
  ) {}

  @Get() @Roles(UserRole.ADMIN)
  list(@Query('academicYearId') academicYearId?: string) {
    return this.service.list(academicYearId);
  }

  @Post() @Roles(UserRole.ADMIN)
  create(@Request() req: any, @Body() dto: CreateNeedGroupDto) {
    return this.service.create(dto, req.user.id);
  }

  @Patch(':id') @Roles(UserRole.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateNeedGroupDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id') @Roles(UserRole.ADMIN)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }

  @Get(':id/members') @Roles(UserRole.ADMIN)
  listMembers(@Param('id') id: string) {
    return this.service.listMembers(id);
  }

  @Post(':id/members') @Roles(UserRole.ADMIN)
  addMembers(@Request() req: any, @Param('id') id: string, @Body() dto: AddNeedGroupMembersDto) {
    return this.service.addMembers(id, dto.studentIds, req.user.id);
  }

  @Delete(':id/members/:studentId') @Roles(UserRole.ADMIN)
  removeMember(@Param('id') id: string, @Param('studentId') studentId: string) {
    return this.service.removeMember(id, studentId);
  }

  @Get('student/:studentId') @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async listForStudent(@Request() req: any, @Param('studentId') studentId: string) {
    if (req.user.role === UserRole.TEACHER && !(await this.teacherAccess.canTeacherAccessStudent(req.user.id, studentId))) {
      throw new ForbiddenException('Sin acceso a este alumno');
    }
    return this.service.listGroupsForStudent(studentId);
  }
}
