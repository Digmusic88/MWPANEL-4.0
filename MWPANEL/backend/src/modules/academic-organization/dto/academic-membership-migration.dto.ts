import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Max,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const PREVIEW_HASH = /^[a-f0-9]{64}$/;
const trimText = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export enum MembershipMigrationResolutionAction {
  ASSIGN_EXISTING_GROUP = 'assign_existing_group',
  RECONSTRUCT_MISSING_GROUP = 'reconstruct_missing_group',
  IGNORE_WITH_REASON = 'ignore_with_reason',
}

export class MembershipMigrationIssueQueryDto {
  @IsUUID()
  academicYearId: string;

  @IsOptional()
  @IsIn(['open', 'resolved', 'ignored_with_reason'])
  status?: 'open' | 'resolved' | 'ignored_with_reason';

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

export class PreviewMembershipMigrationResolutionDto {
  @IsEnum(MembershipMigrationResolutionAction)
  action: MembershipMigrationResolutionAction;

  @ValidateIf(
    value =>
      value.action === MembershipMigrationResolutionAction.ASSIGN_EXISTING_GROUP
  )
  @IsUUID()
  targetSubjectAssignmentId?: string;

  @ValidateIf(
    value =>
      value.action !== MembershipMigrationResolutionAction.IGNORE_WITH_REASON
  )
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  effectiveFrom?: string;

  @Transform(trimText)
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class ResolveMembershipMigrationIssueDto extends PreviewMembershipMigrationResolutionDto {
  @IsString()
  @Matches(PREVIEW_HASH)
  previewHash: string;
}
