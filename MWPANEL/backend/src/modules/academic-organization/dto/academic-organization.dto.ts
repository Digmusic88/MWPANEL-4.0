import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  AcademicRecurrenceType,
  ConflictResourceType,
  ScheduleExceptionType,
  TeachingAssignmentStatus,
  WeekParity,
} from '../academic-organization.types';
import {
  ACADEMIC_CLOCK_TIME,
  normalizeAcademicClockTime,
} from '../academic-clock-time.util';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const trimText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateTeachingAssignmentDto {
  @IsUUID()
  academicYearId: string;

  @IsUUID()
  subjectId: string;

  @IsUUID()
  teacherId: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  classGroupIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  timeSlotIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  classroomIds?: string[];

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validFrom: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validTo: string;

  @IsOptional()
  @IsIn([TeachingAssignmentStatus.DRAFT, TeachingAssignmentStatus.ACTIVE])
  status?: TeachingAssignmentStatus.DRAFT | TeachingAssignmentStatus.ACTIVE;

  @IsOptional()
  @IsBoolean()
  canCreateGroups?: boolean;

  @IsOptional()
  @IsBoolean()
  canManageMemberships?: boolean;

  @IsOptional()
  @IsBoolean()
  canManageSchedule?: boolean;

  @Transform(trimText)
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class CreateTeachingGroupDto {
  @IsUUID()
  teachingAssignmentId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  baseClassGroupIds: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  weeklyHours?: number;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validFrom: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validTo: string;

  @Transform(trimText)
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class MembershipPreviewDto {
  @IsUUID()
  studentId: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveFrom: string;
}

export enum MembershipDecision {
  CANCEL = 'cancel',
  TRANSFER = 'transfer',
}

export class ConfirmMembershipTransferDto extends MembershipPreviewDto {
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  previewHash: string;

  @IsInt()
  @Min(1)
  expectedTargetVersion: number;

  @IsEnum(MembershipDecision)
  decision: MembershipDecision;

  @ValidateIf(value => value.decision === MembershipDecision.TRANSFER)
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class SessionImpactDto {
  @IsUUID()
  subjectAssignmentId: string;

  @IsUUID()
  academicYearId: string;

  @IsUUID()
  classroomId: string;

  /**
   * Ancla de rejilla legacy. Las horas propias de la sesión son canónicas;
   * las peticiones antiguas que no las envían siguen heredándolas de aquí.
   */
  @IsOptional()
  @IsUUID()
  timeSlotId?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  startTime?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  endTime?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  dayOfWeek: number;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  startDate: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  endDate: string;

  @IsEnum(AcademicRecurrenceType)
  recurrenceType: AcademicRecurrenceType;

  @ValidateIf(
    value =>
      value.weekParity !== undefined ||
      [
        AcademicRecurrenceType.ALTERNATING,
        AcademicRecurrenceType.FORTNIGHTLY,
      ].includes(value.recurrenceType)
  )
  @IsIn(['A', 'B'])
  weekParity?: WeekParity;

  @ValidateIf(
    value =>
      value.recurrenceAnchorDate !== undefined ||
      [
        AcademicRecurrenceType.ALTERNATING,
        AcademicRecurrenceType.FORTNIGHTLY,
      ].includes(value.recurrenceType)
  )
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  recurrenceAnchorDate?: string;

  @ValidateIf(value => value.recurrenceType === AcademicRecurrenceType.ONE_OFF)
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  occurrenceDate?: string;

  @IsOptional()
  @IsIn(['Europe/Madrid'])
  timezone?: string;
}

/** Internal-only input. Public DTOs must never let the client choose a
 * conflicting session to exclude; update flows inject the route id server-side.
 */
export type InternalSessionImpact = SessionImpactDto & {
  excludeSessionId?: string;
};

export class CreateAcademicSessionDto extends SessionImpactDto {
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  previewHash: string;

  @IsInt()
  @Min(1)
  expectedGroupVersion: number;

  @Transform(trimText)
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class AcademicClassSessionDto {
  @IsUUID()
  classroomId: string;

  @IsOptional()
  @IsUUID()
  timeSlotId?: string;

  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  startTime: string;

  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  endTime: string;

  @IsInt()
  @Min(1)
  @Max(5)
  dayOfWeek: number;
}

/**
 * Administrative shortcut used from an empty slot in the weekly timetable.
 * It creates the authorization, teaching group and all its initial sessions
 * as one transaction; no client-supplied intermediate identifiers are
 * accepted. The flat session fields remain optional for older clients.
 */
export class CreateAcademicClassDto {
  @IsUUID()
  academicYearId: string;

  @IsUUID()
  subjectId: string;

  @IsUUID()
  teacherId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  baseClassGroupIds: string[];

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  groupName: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  /** @deprecated The server derives this legacy projection from sessions. */
  weeklyHours?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AcademicClassSessionDto)
  sessions?: AcademicClassSessionDto[];

  @IsOptional()
  @IsUUID()
  classroomId?: string;

  @IsOptional()
  @IsUUID()
  timeSlotId?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  startTime?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  endTime?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  dayOfWeek?: number;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  startDate: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  endDate: string;

  @IsEnum(AcademicRecurrenceType)
  recurrenceType: AcademicRecurrenceType;

  @ValidateIf(
    value =>
      value.weekParity !== undefined ||
      [
        AcademicRecurrenceType.ALTERNATING,
        AcademicRecurrenceType.FORTNIGHTLY,
      ].includes(value.recurrenceType)
  )
  @IsIn(['A', 'B'])
  weekParity?: WeekParity;

  @ValidateIf(
    value =>
      value.recurrenceAnchorDate !== undefined ||
      [
        AcademicRecurrenceType.ALTERNATING,
        AcademicRecurrenceType.FORTNIGHTLY,
      ].includes(value.recurrenceType)
  )
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  recurrenceAnchorDate?: string;

  @ValidateIf(value => value.recurrenceType === AcademicRecurrenceType.ONE_OFF)
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  occurrenceDate?: string;

  @IsOptional()
  @IsIn(['Europe/Madrid'])
  timezone?: string;

  @Transform(trimText)
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class CreateScheduleExceptionDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  exceptionDate: string;

  @IsEnum(ScheduleExceptionType)
  type: ScheduleExceptionType;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  replacementDate?: string;

  @IsOptional()
  @IsUUID()
  replacementTimeSlotId?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  replacementStartTime?: string;

  @IsOptional()
  @Transform(({ value }) => normalizeAcademicClockTime(value))
  @IsString()
  @Matches(ACADEMIC_CLOCK_TIME)
  replacementEndTime?: string;

  @IsOptional()
  @IsUUID()
  replacementClassroomId?: string;

  @IsOptional()
  @IsUUID()
  replacementTeacherId?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class DecideTransferRequestDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class CreateConflictExceptionDto {
  @IsUUID()
  academicYearId: string;

  @IsEnum(ConflictResourceType)
  resourceType: ConflictResourceType;

  @IsUUID()
  resourceId: string;

  @IsUUID()
  subjectAssignmentId: string;

  @IsUUID()
  conflictingSubjectAssignmentId: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validFrom: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validTo: string;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}
