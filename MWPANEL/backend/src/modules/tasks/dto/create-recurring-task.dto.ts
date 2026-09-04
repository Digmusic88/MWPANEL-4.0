import { IsEnum, IsDateString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { CreateTaskDto } from './create-task.dto';
import { TaskRecurrenceFrequency } from '../entities';

export class CreateRecurringTaskDto extends CreateTaskDto {
  @ApiProperty({
    description: 'Frecuencia de repetición de la serie',
    enum: TaskRecurrenceFrequency,
    example: TaskRecurrenceFrequency.WEEKLY,
  })
  @IsEnum(TaskRecurrenceFrequency)
  frequency: TaskRecurrenceFrequency;

  @ApiProperty({
    description: 'Fecha fin de la serie (inclusive) — se generan ocurrencias hasta esta fecha',
    example: '2025-12-20T23:59:00Z',
  })
  @IsDateString()
  endDate: string;
}
