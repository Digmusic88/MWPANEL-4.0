import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export enum AcademicCalendarEventType {
  HOLIDAY = 'holiday',
  EXAM_DAY = 'exam_day',
  SPECIAL_EVENT = 'special_event',
  NO_CLASSES = 'no_classes',
  TEACHER_MEETING = 'teacher_meeting',
  PARENT_MEETING = 'parent_meeting',
}

export class CreateAcademicCalendarEntryDto {
  @IsUUID()
  academicYearId: string;

  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  date: string;

  @IsEnum(AcademicCalendarEventType)
  type: AcademicCalendarEventType;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsBoolean()
  affectsClasses: boolean;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class UpdateAcademicCalendarEntryDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  date?: string;

  @IsOptional()
  @IsEnum(AcademicCalendarEventType)
  type?: AcademicCalendarEventType;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  affectsClasses?: boolean;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class ArchiveAcademicCalendarEntryDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}
