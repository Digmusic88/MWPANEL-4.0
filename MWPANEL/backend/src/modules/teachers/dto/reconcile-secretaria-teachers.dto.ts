import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';

export enum TeacherReplicationMode {
  MANUAL = 'manual',
  AUTOMATIC = 'automatic',
  BACKFILL = 'backfill',
}

export class SecretariaTeacherSelectionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  teacherIds: string[];

  /**
   * Idempotency/correlation key supplied by the caller. A successful retry
   * with the same key and teacher id returns the original result.
   */
  @IsOptional()
  @IsUUID('4')
  correlationId?: string;
}

export class ReconcileSecretariaTeachersDto extends SecretariaTeacherSelectionDto {
  @IsOptional()
  @IsEnum(TeacherReplicationMode)
  mode?: TeacherReplicationMode;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
