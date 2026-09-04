import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
  UsePipes,
  ValidationPipe,
  ForbiddenException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FamilyAccessService } from '../../common/family-access/family-access.service';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../users/entities/user.entity';
import {
  AcademicAuditQueryDto,
  ArchiveAcademicSessionDto,
  ArchiveSessionImpactDto,
  AssignGroupTeacherDto,
  BulkMembershipPreviewDto,
  CloseMembershipDto,
  ConfirmBulkMembershipDto,
  ConfirmPrimaryTeacherChangeDto,
  EndGroupTeacherDto,
  PreviewPrimaryTeacherChangeDto,
  TeachingAssignmentLifecycleDto,
  TeachingGroupLifecycleDto,
  TransferRequestQueryDto,
  UpdateAcademicSessionDto,
  UpdateGroupTeacherDto,
  UpdateTeachingAssignmentDto,
  UpdateTeachingGroupDto,
} from './dto/academic-lifecycle.dto';
import {
  ConfirmMembershipTransferDto,
  CreateAcademicClassDto,
  CreateAcademicSessionDto,
  CreateConflictExceptionDto,
  CreateScheduleExceptionDto,
  CreateTeachingAssignmentDto,
  CreateTeachingGroupDto,
  DecideTransferRequestDto,
  MembershipPreviewDto,
  SessionImpactDto,
} from './dto/academic-organization.dto';
import {
  SaveSessionAttendanceDto,
  SessionAttendanceQueryDto,
} from './dto/academic-session-attendance.dto';
import {
  MembershipMigrationIssueQueryDto,
  PreviewMembershipMigrationResolutionDto,
  ResolveMembershipMigrationIssueDto,
} from './dto/academic-membership-migration.dto';
import {
  AuthenticatedAcademicActor,
  TeachingAssignmentStatus,
  TeachingGroupStatus,
  TransferRequestStatus,
} from './academic-organization.types';
import { AcademicLifecycleService } from './services/academic-lifecycle.service';
import { AcademicBulkMembershipService } from './services/academic-bulk-membership.service';
import { AcademicClassCommandService } from './services/academic-class-command.service';
import { AcademicOrganizationService } from './services/academic-organization.service';
import { AcademicSessionCommandService } from './services/academic-session-command.service';
import { AcademicSessionAttendanceService } from './services/academic-session-attendance.service';
import { AcademicSessionLifecycleService } from './services/academic-session-lifecycle.service';
import { AcademicTransferService } from './services/academic-transfer.service';
import { AcademicMembershipMigrationService } from './services/academic-membership-migration.service';

export const academicOrganizationValidationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  skipMissingProperties: false,
  transformOptions: { enableImplicitConversion: false },
});

@ApiTags('academic-organization')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UsePipes(academicOrganizationValidationPipe)
@Controller('academic-organization')
export class AcademicOrganizationController {
  constructor(
    private readonly organization: AcademicOrganizationService,
    private readonly lifecycle: AcademicLifecycleService,
    private readonly bulkMemberships: AcademicBulkMembershipService,
    private readonly classes: AcademicClassCommandService,
    private readonly transfers: AcademicTransferService,
    private readonly sessions: AcademicSessionCommandService,
    private readonly sessionLifecycle: AcademicSessionLifecycleService,
    private readonly familyAccess: FamilyAccessService,
    private readonly sessionAttendance: AcademicSessionAttendanceService,
    private readonly membershipMigrations: AcademicMembershipMigrationService
  ) {}

  @Post('classes')
  @Roles(UserRole.ADMIN)
  createClassFromTimetable(
    @Request() request: any,
    @Body() dto: CreateAcademicClassDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.classes.create(this.actor(request), dto, idempotencyKey);
  }

  @Get('summary')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async summary(
    @Request() request: any,
    @Query('academicYearId', ParseUUIDPipe) academicYearId: string,
    @Query('studentId') studentId?: string
  ) {
    const actor = this.actor(request);
    await this.assertFamilyStudent(actor, studentId);
    return this.organization.getSummary(actor, {
      academicYearId,
      selectedStudentId: studentId,
    });
  }

  @Get('teaching-assignments')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  listTeachingAssignments(
    @Request() request: any,
    @Query('academicYearId', ParseUUIDPipe) academicYearId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    return this.organization.listTeachingAssignments(
      this.actor(request),
      academicYearId,
      {
        limit: this.toInteger(limit),
        offset: this.toInteger(offset),
      }
    );
  }

  @Post('teaching-assignments')
  @Roles(UserRole.ADMIN)
  createTeachingAssignment(
    @Request() request: any,
    @Body() dto: CreateTeachingAssignmentDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.organization.createTeachingAssignment(
      this.actor(request),
      dto,
      idempotencyKey
    );
  }

  @Patch('teaching-assignments/:id')
  @Roles(UserRole.ADMIN)
  updateTeachingAssignment(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Body() dto: UpdateTeachingAssignmentDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.updateTeachingAssignment(
      this.actor(request),
      assignmentId,
      dto,
      idempotencyKey
    );
  }

  @Post('teaching-assignments/:id/activate')
  @Roles(UserRole.ADMIN)
  activateTeachingAssignment(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Body() dto: TeachingAssignmentLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.transitionTeachingAssignment(
      this.actor(request),
      assignmentId,
      TeachingAssignmentStatus.ACTIVE,
      dto,
      idempotencyKey
    );
  }

  @Post('teaching-assignments/:id/suspend')
  @Roles(UserRole.ADMIN)
  suspendTeachingAssignment(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Body() dto: TeachingAssignmentLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.transitionTeachingAssignment(
      this.actor(request),
      assignmentId,
      TeachingAssignmentStatus.SUSPENDED,
      dto,
      idempotencyKey
    );
  }

  @Post('teaching-assignments/:id/archive')
  @Roles(UserRole.ADMIN)
  archiveTeachingAssignment(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Body() dto: TeachingAssignmentLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.transitionTeachingAssignment(
      this.actor(request),
      assignmentId,
      TeachingAssignmentStatus.ARCHIVED,
      dto,
      idempotencyKey
    );
  }

  @Delete('teaching-assignments/:id')
  @Roles(UserRole.ADMIN)
  deleteTeachingAssignment(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) assignmentId: string,
    @Body() dto: TeachingAssignmentLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.deleteTeachingAssignment(
      this.actor(request),
      assignmentId,
      dto,
      idempotencyKey
    );
  }

  @Get('groups')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async listGroups(
    @Request() request: any,
    @Query('academicYearId', ParseUUIDPipe) academicYearId: string,
    @Query('status') status?: string,
    @Query('studentId') studentId?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    const actor = this.actor(request);
    await this.assertFamilyStudent(actor, studentId);
    return this.organization.listGroups(actor, {
      academicYearId,
      status,
      selectedStudentId: studentId,
      limit: this.toInteger(limit),
      offset: this.toInteger(offset),
    });
  }

  @Post('groups')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  createGroup(
    @Request() request: any,
    @Body() dto: CreateTeachingGroupDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.organization.createGroup(
      this.actor(request),
      dto,
      idempotencyKey
    );
  }

  @Patch('groups/:id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  updateGroup(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: UpdateTeachingGroupDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.updateGroup(
      this.actor(request),
      groupId,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/activate')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  activateGroup(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: TeachingGroupLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.transitionGroup(
      this.actor(request),
      groupId,
      TeachingGroupStatus.ACTIVE,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/finalize')
  @Roles(UserRole.ADMIN)
  finalizeGroup(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: TeachingGroupLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.transitionGroup(
      this.actor(request),
      groupId,
      TeachingGroupStatus.FINALIZED,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/archive')
  @Roles(UserRole.ADMIN)
  archiveGroup(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: TeachingGroupLifecycleDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.transitionGroup(
      this.actor(request),
      groupId,
      TeachingGroupStatus.ARCHIVED,
      dto,
      idempotencyKey
    );
  }

  @Get('groups/:id/context')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async groupContext(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Query('studentId') studentId?: string
  ) {
    const actor = this.actor(request);
    await this.assertFamilyStudent(actor, studentId);
    return this.organization.getGroupContext(actor, groupId, studentId);
  }

  @Get('groups/:id/student-pool')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  studentPool(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Query('query') query?: string,
    @Query('educationalLevelId') educationalLevelId?: string,
    @Query('cycleId') cycleId?: string,
    @Query('courseId') courseId?: string,
    @Query('classGroupId') classGroupId?: string,
    @Query('effectiveFrom') effectiveFrom?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    return this.organization.getStudentPool(this.actor(request), groupId, {
      query,
      educationalLevelId,
      cycleId,
      courseId,
      classGroupId,
      effectiveFrom,
      limit: this.toInteger(limit),
      offset: this.toInteger(offset),
    });
  }

  @Post('groups/:id/memberships/preview')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  previewMembership(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: MembershipPreviewDto
  ) {
    return this.transfers.preview(this.actor(request), groupId, dto);
  }

  @Post('groups/:id/memberships/confirm')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  confirmMembership(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: ConfirmMembershipTransferDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.transfers.confirm(
      this.actor(request),
      groupId,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/memberships/batch-preview')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  previewBulkMemberships(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: BulkMembershipPreviewDto
  ) {
    return this.bulkMemberships.preview(this.actor(request), groupId, dto);
  }

  @Post('groups/:id/memberships/batch-confirm')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  confirmBulkMemberships(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: ConfirmBulkMembershipDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.bulkMemberships.confirm(
      this.actor(request),
      groupId,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:groupId/memberships/:membershipId/close')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  closeMembership(
    @Request() request: any,
    @Param('groupId', ParseUUIDPipe) groupId: string,
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body() dto: CloseMembershipDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.closeMembership(
      this.actor(request),
      groupId,
      membershipId,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/teachers')
  @Roles(UserRole.ADMIN)
  assignGroupTeacher(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: AssignGroupTeacherDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.assignGroupTeacher(
      this.actor(request),
      groupId,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/primary-teacher-impact')
  @Roles(UserRole.ADMIN)
  previewPrimaryTeacherChange(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: PreviewPrimaryTeacherChangeDto
  ) {
    return this.lifecycle.previewPrimaryTeacherChange(
      this.actor(request),
      groupId,
      dto
    );
  }

  @Patch('groups/:id/primary-teacher')
  @Roles(UserRole.ADMIN)
  confirmPrimaryTeacherChange(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body() dto: ConfirmPrimaryTeacherChangeDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.confirmPrimaryTeacherChange(
      this.actor(request),
      groupId,
      dto,
      idempotencyKey
    );
  }

  @Patch('groups/:id/teachers/:teacherLinkId')
  @Roles(UserRole.ADMIN)
  updateGroupTeacher(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('teacherLinkId', ParseUUIDPipe) teacherLinkId: string,
    @Body() dto: UpdateGroupTeacherDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.updateGroupTeacher(
      this.actor(request),
      groupId,
      teacherLinkId,
      dto,
      idempotencyKey
    );
  }

  @Post('groups/:id/teachers/:teacherLinkId/end')
  @Roles(UserRole.ADMIN)
  endGroupTeacher(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('teacherLinkId', ParseUUIDPipe) teacherLinkId: string,
    @Body() dto: EndGroupTeacherDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.lifecycle.endGroupTeacher(
      this.actor(request),
      groupId,
      teacherLinkId,
      dto,
      idempotencyKey
    );
  }

  @Get('sessions')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async listSessions(
    @Request() request: any,
    @Query('academicYearId', ParseUUIDPipe) academicYearId: string,
    @Query('subjectAssignmentId') subjectAssignmentId?: string,
    @Query('studentId') studentId?: string
  ) {
    const actor = this.actor(request);
    await this.assertFamilyStudent(actor, studentId);
    return this.organization.listSessions(
      actor,
      academicYearId,
      subjectAssignmentId,
      studentId
    );
  }

  @Get('sessions/:id/attendance')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async getSessionAttendance(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Query() query: SessionAttendanceQueryDto
  ) {
    const actor = this.actor(request);
    await this.assertFamilyStudent(actor, query.studentId);
    return this.sessionAttendance.getRoster(
      actor,
      sessionId,
      query.occurrenceDate,
      query.studentId
    );
  }

  @Post('sessions/:id/attendance')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  saveSessionAttendance(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: SaveSessionAttendanceDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.sessionAttendance.save(
      this.actor(request),
      sessionId,
      dto,
      idempotencyKey
    );
  }

  @Post('sessions/impact')
  @Roles(UserRole.ADMIN)
  previewSession(@Request() request: any, @Body() dto: SessionImpactDto) {
    return this.sessions.preview(this.actor(request), dto);
  }

  @Post('sessions/:id/impact')
  @Roles(UserRole.ADMIN)
  previewSessionUpdate(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: SessionImpactDto
  ) {
    return this.sessions.previewUpdate(this.actor(request), sessionId, dto);
  }

  @Post('sessions')
  @Roles(UserRole.ADMIN)
  createSession(
    @Request() request: any,
    @Body() dto: CreateAcademicSessionDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.sessions.create(this.actor(request), dto, idempotencyKey);
  }

  @Patch('sessions/:id')
  @Roles(UserRole.ADMIN)
  updateSession(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: UpdateAcademicSessionDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.sessionLifecycle.update(
      this.actor(request),
      sessionId,
      dto,
      idempotencyKey
    );
  }

  @Post('sessions/:id/archive-impact')
  @Roles(UserRole.ADMIN)
  previewArchiveSession(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: ArchiveSessionImpactDto
  ) {
    return this.sessionLifecycle.previewArchive(
      this.actor(request),
      sessionId,
      dto
    );
  }

  @Post('sessions/:id/archive')
  @Roles(UserRole.ADMIN)
  archiveSession(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: ArchiveAcademicSessionDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.sessionLifecycle.archive(
      this.actor(request),
      sessionId,
      dto,
      idempotencyKey
    );
  }

  @Post('sessions/:id/exceptions')
  @Roles(UserRole.ADMIN)
  createSessionException(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) sessionId: string,
    @Body() dto: CreateScheduleExceptionDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.sessions.createException(
      this.actor(request),
      sessionId,
      dto,
      idempotencyKey
    );
  }

  @Post('conflict-exceptions')
  @Roles(UserRole.ADMIN)
  createConflictException(
    @Request() request: any,
    @Body() dto: CreateConflictExceptionDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.sessions.createConflictException(
      this.actor(request),
      dto,
      idempotencyKey
    );
  }

  @Get('transfer-requests')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  listTransferRequests(
    @Request() request: any,
    @Query() query: TransferRequestQueryDto
  ) {
    return this.transfers.listRequests(this.actor(request), query);
  }

  @Post('transfer-requests/:id/approve')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  approveTransfer(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) requestId: string,
    @Body() dto: DecideTransferRequestDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.transfers.approve(
      this.actor(request),
      requestId,
      dto,
      idempotencyKey
    );
  }

  @Post('transfer-requests/:id/reject')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  rejectTransfer(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) requestId: string,
    @Body() dto: DecideTransferRequestDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.transfers.reject(
      this.actor(request),
      requestId,
      dto,
      idempotencyKey
    );
  }

  @Get('audit')
  @Roles(UserRole.ADMIN)
  listAudit(@Request() request: any, @Query() query: AcademicAuditQueryDto) {
    return this.lifecycle.listAudit(this.actor(request), query);
  }

  @Get('membership-migration-issues')
  @Roles(UserRole.ADMIN)
  listMembershipMigrationIssues(
    @Request() request: any,
    @Query() query: MembershipMigrationIssueQueryDto
  ) {
    return this.membershipMigrations.list(this.actor(request), query);
  }

  @Get('membership-migration-issues/:id')
  @Roles(UserRole.ADMIN)
  getMembershipMigrationIssue(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) issueId: string
  ) {
    return this.membershipMigrations.get(this.actor(request), issueId);
  }

  @Post('membership-migration-issues/:id/preview')
  @Roles(UserRole.ADMIN)
  previewMembershipMigrationResolution(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) issueId: string,
    @Body() dto: PreviewMembershipMigrationResolutionDto
  ) {
    return this.membershipMigrations.preview(this.actor(request), issueId, dto);
  }

  @Post('membership-migration-issues/:id/resolve')
  @Roles(UserRole.ADMIN)
  resolveMembershipMigrationIssue(
    @Request() request: any,
    @Param('id', ParseUUIDPipe) issueId: string,
    @Body() dto: ResolveMembershipMigrationIssueDto,
    @Headers('idempotency-key') idempotencyKey: string
  ) {
    return this.membershipMigrations.resolve(
      this.actor(request),
      issueId,
      dto,
      idempotencyKey
    );
  }

  private actor(request: any): AuthenticatedAcademicActor {
    return {
      id: request.user?.id || request.user?.sub || request.user?.userId,
      role: request.user?.role,
    };
  }

  private async assertFamilyStudent(
    actor: AuthenticatedAcademicActor,
    studentId?: string
  ) {
    if (actor.role !== UserRole.FAMILY) return;
    if (
      !studentId ||
      !(await this.familyAccess.canFamilyAccessStudent(actor.id, studentId))
    ) {
      throw new ForbiddenException(
        'Debe seleccionar un alumno legalmente vinculado'
      );
    }
  }

  private toInteger(value?: string): number | undefined {
    if (value === undefined) return undefined;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
}
