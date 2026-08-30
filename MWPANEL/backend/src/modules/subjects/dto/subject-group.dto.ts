import { IsArray, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateSubjectGroupDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsUUID()
  teacherId: string;

  @IsUUID()
  academicYearId: string;

  // Grupos base de los que se nutre la Bolsa (permite mezclar G4+G3).
  @IsArray()
  @IsUUID('all', { each: true })
  @IsOptional()
  baseClassGroupIds?: string[];
}

export class UpdateSubjectGroupDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsUUID()
  @IsOptional()
  teacherId?: string;
}

export class SetGroupStudentsDto {
  // Lista COMPLETA de alumnos que quedan en esta agrupación (idempotente).
  @IsArray()
  @IsUUID('all', { each: true })
  studentIds: string[];
}
