import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class TeacherReplicationSelectionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  teacherIds: string[];

  @IsOptional()
  @IsUUID('4')
  correlationId?: string;
}

export class TeacherReplicationRequestDto extends TeacherReplicationSelectionDto {
  @IsOptional()
  @IsIn(['manual', 'automatic', 'backfill'])
  mode?: 'manual' | 'automatic' | 'backfill';

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
