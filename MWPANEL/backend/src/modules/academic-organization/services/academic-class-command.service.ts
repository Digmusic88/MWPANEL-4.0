import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { TeachingAssignmentStatus } from '../academic-organization.types';
import { AuthenticatedAcademicActor } from '../academic-organization.types';
import {
  AcademicClassSessionDto,
  CreateAcademicClassDto,
  CreateAcademicSessionDto,
  CreateTeachingAssignmentDto,
  CreateTeachingGroupDto,
  SessionImpactDto,
} from '../dto/academic-organization.dto';
import { academicClockMinutes } from '../academic-clock-time.util';
import {
  AcademicCommandSupportService,
  normalizeAcademicReason,
} from './academic-command-support.service';
import { AcademicOrganizationService } from './academic-organization.service';
import { AcademicSessionCommandService } from './academic-session-command.service';

@Injectable()
export class AcademicClassCommandService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly organization: AcademicOrganizationService,
    private readonly sessions: AcademicSessionCommandService,
    private readonly commands: AcademicCommandSupportService
  ) {}

  async create(
    actor: AuthenticatedAcademicActor,
    dto: CreateAcademicClassDto,
    idempotencyKey: string
  ) {
    if (actor.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'La creación directa de clases corresponde a Administración'
      );
    }
    const reason = normalizeAcademicReason(dto.reason);
    const normalizedDto = { ...dto, reason };
    const sessionInputs = this.resolveSessionInputs(dto);

    return this.dataSource.transaction(async manager => {
      const idempotency = await this.commands.beginIdempotent<any>(
        manager,
        actor.id,
        'create_academic_class_from_timetable',
        idempotencyKey,
        normalizedDto
      );
      if (idempotency.replay) return idempotency.replay;

      const baseClassGroupIds = [...dto.baseClassGroupIds].sort();
      const classroomIds = [
        ...new Set(sessionInputs.map(session => session.classroomId)),
      ];
      const timeSlotIds = [
        ...new Set(
          sessionInputs.flatMap(session =>
            session.timeSlotId ? [session.timeSlotId] : []
          )
        ),
      ];
      await this.commands.lockResources(manager, [
        `academic-year:${dto.academicYearId}`,
        `year:${dto.academicYearId}`,
        `subject:${dto.subjectId}`,
        `teacher:${dto.teacherId}`,
        ...classroomIds.map(id => `classroom:${id}`),
        ...timeSlotIds.map(id => `time-slot:${id}`),
        ...baseClassGroupIds.map(id => `base-group:${id}`),
      ]);

      const correlationId = this.commands.newCorrelationId();
      const assignmentDto: CreateTeachingAssignmentDto = {
        academicYearId: dto.academicYearId,
        subjectId: dto.subjectId,
        teacherId: dto.teacherId,
        classGroupIds: baseClassGroupIds,
        // The teacher does not build the centre timetable. Empty schedule
        // scopes keep future administrative moves possible while the server
        // endpoints remain ADMIN-only.
        timeSlotIds: [],
        classroomIds: [],
        validFrom: dto.startDate,
        validTo: dto.endDate,
        status: TeachingAssignmentStatus.ACTIVE,
        canCreateGroups: false,
        canManageMemberships: true,
        canManageSchedule: false,
        reason,
      };
      const assignment =
        await this.organization.createTeachingAssignmentInTransaction(
          manager,
          actor,
          assignmentDto,
          correlationId
        );

      const groupDto: CreateTeachingGroupDto = {
        teachingAssignmentId: assignment.id,
        name: dto.groupName,
        baseClassGroupIds,
        // weeklyHours is an integer legacy projection. In this workflow it
        // represents real weekly teaching periods; the exact clock duration
        // remains canonical in each schedule session.
        weeklyHours: sessionInputs.length,
        validFrom: dto.startDate,
        validTo: dto.endDate,
        reason,
      };
      const group = await this.organization.createGroupInTransaction(
        manager,
        actor,
        groupDto,
        correlationId
      );

      let groupVersion = Number(group.organizationVersion);
      const impacts: any[] = [];
      const createdSessions: any[] = [];
      for (const sessionInput of sessionInputs) {
        const impactDto: SessionImpactDto = {
          subjectAssignmentId: group.id,
          academicYearId: dto.academicYearId,
          ...sessionInput,
          startDate: dto.startDate,
          endDate: dto.endDate,
          recurrenceType: dto.recurrenceType,
          weekParity: dto.weekParity,
          recurrenceAnchorDate: dto.recurrenceAnchorDate,
          occurrenceDate: dto.occurrenceDate,
          timezone: dto.timezone || 'Europe/Madrid',
        };
        const impact = await this.sessions.preview(actor, impactDto, manager);
        const sessionDto: CreateAcademicSessionDto = {
          ...impactDto,
          previewHash: impact.previewHash,
          expectedGroupVersion: groupVersion,
          reason,
        };
        const createdSession = await this.sessions.createInTransaction(
          manager,
          actor,
          sessionDto,
          correlationId
        );
        groupVersion = Number(createdSession.groupVersion);
        impacts.push(impact);
        createdSessions.push(createdSession);
      }

      const response = {
        assignment,
        group: {
          ...group,
          organizationVersion: groupVersion,
        },
        // Singular keys keep existing clients compatible.
        session: createdSessions[0],
        sessions: createdSessions,
        impact: impacts[0],
        impacts,
        correlationId,
      };
      await this.commands.completeIdempotent(manager, idempotency, response);
      return response;
    });
  }

  private resolveSessionInputs(
    dto: CreateAcademicClassDto
  ): AcademicClassSessionDto[] {
    const sessions = dto.sessions?.length
      ? dto.sessions
      : dto.classroomId &&
        dto.startTime &&
        dto.endTime &&
        dto.dayOfWeek !== undefined
      ? [
          {
            classroomId: dto.classroomId,
            timeSlotId: dto.timeSlotId,
            startTime: dto.startTime,
            endTime: dto.endTime,
            dayOfWeek: dto.dayOfWeek,
          },
        ]
      : [];
    if (!sessions.length || sessions.length > 20) {
      throw new BadRequestException(
        'La clase debe incluir entre 1 y 20 sesiones configuradas'
      );
    }
    sessions.forEach((session, index) => {
      const duration =
        academicClockMinutes(session.endTime) -
        academicClockMinutes(session.startTime);
      if (duration < 15 || duration > 12 * 60) {
        throw new BadRequestException(
          `La sesión ${index + 1} debe durar entre 15 minutos y 12 horas`
        );
      }
    });
    return sessions;
  }
}
