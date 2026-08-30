import { IsIn, IsUUID, IsOptional, IsString, IsArray, ValidateNested, IsDateString } from 'class-validator';
import { Type } from 'class-transformer';

export class SaveSubjectTaskRecordDto {
  @IsUUID() studentId: string;
  @IsIn(['verde', 'naranja', 'roja']) level: 'verde' | 'naranja' | 'roja';
  @IsOptional() @IsString() notes?: string;
}

export class SaveSubjectTaskDayDto {
  @IsDateString() date: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveSubjectTaskRecordDto)
  records: SaveSubjectTaskRecordDto[];
}
