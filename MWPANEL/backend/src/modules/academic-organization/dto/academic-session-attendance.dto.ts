import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ONLY = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export enum SessionAttendanceStatus {
  PRESENT = 'present',
  ABSENT = 'absent',
  LATE = 'late',
  JUSTIFIED_LATE = 'justified_late',
  EARLY_DEPARTURE = 'early_departure',
  JUSTIFIED_ABSENCE = 'justified_absence',
}

export class SessionAttendanceQueryDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  occurrenceDate: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;
}

export class SessionAttendanceItemDto {
  @IsUUID()
  studentId: string;

  @IsEnum(SessionAttendanceStatus)
  status: SessionAttendanceStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  justification?: string;

  @IsOptional()
  @Matches(TIME_ONLY)
  arrivalTime?: string;

  @IsOptional()
  @Matches(TIME_ONLY)
  departureTime?: string;

  /** Obligatorio al corregir un registro existente; ausente para uno nuevo. */
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class SaveSessionAttendanceDto {
  @IsDateString({ strict: true })
  @Matches(DATE_ONLY)
  occurrenceDate: string;

  /** Versiones devueltas al abrir la lista; evitan guardar sobre horario obsoleto. */
  @IsInt()
  @Min(1)
  expectedSessionVersion: number;

  @IsInt()
  @Min(1)
  expectedGroupVersion: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SessionAttendanceItemDto)
  records: SessionAttendanceItemDto[];

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}
