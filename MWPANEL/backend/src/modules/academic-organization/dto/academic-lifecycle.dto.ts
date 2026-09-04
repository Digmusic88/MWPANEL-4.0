import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  GroupTeacherRole,
  TransferRequestStatus,
} from '../academic-organization.types';
import { SessionImpactDto } from './academic-organization.dto';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const PREVIEW_HASH = /^[a-f0-9]{64}$/;

export class VersionedAcademicCommandDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class UpdateTeachingAssignmentDto extends VersionedAcademicCommandDto {
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validFrom?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validTo?: string;

  @IsOptional()
  @IsBoolean()
  canCreateGroups?: boolean;

  @IsOptional()
  @IsBoolean()
  canManageMemberships?: boolean;

  @IsOptional()
  @IsBoolean()
  canManageSchedule?: boolean;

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
}

export class TeachingAssignmentLifecycleDto extends VersionedAcademicCommandDto {}

export class UpdateTeachingGroupDto extends VersionedAcademicCommandDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  weeklyHours?: number;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  baseClassGroupIds?: string[];

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validFrom?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  validTo?: string;
}

export class TeachingGroupLifecycleDto extends VersionedAcademicCommandDto {}

export class UpdateAcademicSessionDto extends SessionImpactDto {
  @IsString()
  @Matches(PREVIEW_HASH)
  previewHash: string;

  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class ArchiveSessionImpactDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveDate: string;
}

export class ArchiveAcademicSessionDto extends VersionedAcademicCommandDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveDate: string;

  @IsString()
  @Matches(PREVIEW_HASH)
  previewHash: string;
}

export class CloseMembershipDto extends VersionedAcademicCommandDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveTo: string;
}

export class BulkMembershipPreviewDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  studentIds: string[];

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveFrom: string;
}

export class ConfirmBulkMembershipDto extends BulkMembershipPreviewDto {
  @IsInt()
  @Min(1)
  expectedTargetVersion: number;

  @IsString()
  @Matches(PREVIEW_HASH)
  previewHash: string;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class AssignGroupTeacherDto {
  @IsUUID()
  teacherId: string;

  @IsIn([
    GroupTeacherRole.CO_TEACHER,
    GroupTeacherRole.SUBSTITUTE,
    GroupTeacherRole.SUPPORT,
  ])
  role:
    | GroupTeacherRole.CO_TEACHER
    | GroupTeacherRole.SUBSTITUTE
    | GroupTeacherRole.SUPPORT;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveFrom: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveTo?: string | null;

  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class UpdateGroupTeacherDto extends VersionedAcademicCommandDto {
  @IsOptional()
  @IsIn([
    GroupTeacherRole.CO_TEACHER,
    GroupTeacherRole.SUBSTITUTE,
    GroupTeacherRole.SUPPORT,
  ])
  role?:
    | GroupTeacherRole.CO_TEACHER
    | GroupTeacherRole.SUBSTITUTE
    | GroupTeacherRole.SUPPORT;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveFrom?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveTo?: string | null;
}

export class EndGroupTeacherDto extends VersionedAcademicCommandDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveTo: string;
}

export class PreviewPrimaryTeacherChangeDto {
  @IsUUID()
  targetTeachingAssignmentId: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveFrom: string;
}

export class ConfirmPrimaryTeacherChangeDto extends PreviewPrimaryTeacherChangeDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @Matches(PREVIEW_HASH)
  previewHash: string;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class AcademicAuditQueryDto {
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  entityType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  entityId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  action?: string;

  @IsOptional()
  @IsUUID()
  actorUserId?: string;

  @IsOptional()
  @IsUUID()
  subjectAssignmentId?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  correlationId?: string;

  @IsOptional()
  @IsIn(['success', 'rejected', 'failed', 'pending_approval'])
  result?: 'success' | 'rejected' | 'failed' | 'pending_approval';

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  from?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class TransferRequestQueryDto {
  @IsUUID()
  academicYearId: string;

  @IsOptional()
  @IsIn(Object.values(TransferRequestStatus))
  status?: TransferRequestStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
