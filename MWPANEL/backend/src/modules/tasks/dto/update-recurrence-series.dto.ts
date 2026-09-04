import { IsOptional, IsString, IsEnum, IsNumber, IsBoolean, IsUUID, Min, Max } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TaskPriority, TaskValuationType } from '../entities/task.entity';

export class UpdateRecurrenceSeriesDto {
  @ApiPropertyOptional({ description: 'Título de la tarea' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ description: 'Descripción general (visible para padres)' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Instrucciones detalladas' })
  @IsOptional()
  @IsString()
  instructions?: string;

  @ApiPropertyOptional({ description: 'Notas privadas del profesor' })
  @IsOptional()
  @IsString()
  teachernotes?: string;

  @ApiPropertyOptional({ description: 'Prioridad', enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ description: 'Tipo de valoración', enum: TaskValuationType })
  @IsOptional()
  @IsEnum(TaskValuationType)
  valuationType?: TaskValuationType;

  @ApiPropertyOptional({ description: 'Puntuación máxima' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  maxPoints?: number;

  @ApiPropertyOptional({ description: 'ID de la rúbrica asociada' })
  @IsOptional()
  @IsUUID()
  rubricId?: string;

  @ApiPropertyOptional({ description: 'Requiere archivo adjunto' })
  @IsOptional()
  @IsBoolean()
  requiresFile?: boolean;

  @ApiPropertyOptional({ description: 'Notificar a las familias' })
  @IsOptional()
  @IsBoolean()
  notifyFamilies?: boolean;

  @ApiPropertyOptional({ description: 'ID de la categoría del cuaderno' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
