import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateAgendaCommentDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1, { message: 'El comentario no puede estar vacío' })
  @MaxLength(2000, { message: 'El comentario no puede superar los 2000 caracteres' })
  content: string;

  @IsOptional()
  @IsUUID('4')
  parentCommentId?: string;
}

export class UpdateAgendaCommentDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1, { message: 'El comentario no puede estar vacío' })
  @MaxLength(2000, { message: 'El comentario no puede superar los 2000 caracteres' })
  content: string;
}
