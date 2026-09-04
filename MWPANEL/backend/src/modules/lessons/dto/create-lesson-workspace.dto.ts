import { IsUUID, IsOptional, IsBoolean, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateLessonWorkspaceDto {
  @ApiPropertyOptional({
    description: 'Nombre visible opcional de la biblioteca. No sustituye al nombre académico de la asignatura.',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({
    description: 'Descripción opcional del propósito o contenido de la biblioteca.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'ID de la asignación de asignatura (subject_assignment)',
    example: '123e4567-e89b-12d3-a456-426614174000'
  })
  @IsUUID()
  subjectAssignmentId: string;

  @ApiPropertyOptional({
    description: 'ID de la carpeta raíz en Google Drive (se genera automáticamente si no se proporciona)',
    example: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
  })
  @IsOptional()
  driveFolderId?: string;

  @ApiPropertyOptional({
    description: 'Estado activo del workspace',
    default: true
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateLessonWorkspaceDto {
  @ApiPropertyOptional({
    description: 'Nueva asignación académica canónica para el espacio.',
  })
  @IsOptional()
  @IsUUID()
  subjectAssignmentId?: string;

  @ApiPropertyOptional({
    description: 'Nombre visible opcional. En blanco se utiliza el nombre de la asignatura vinculada.',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({
    description: 'Descripción opcional del espacio.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Estado activo del espacio.' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
