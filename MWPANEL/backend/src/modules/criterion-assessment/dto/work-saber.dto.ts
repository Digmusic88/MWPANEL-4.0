import { IsArray, IsIn, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class WorkSaberMarkDto {
  @IsString() basicKnowledgeId: string;
  @IsIn(['NOT_ACHIEVED', 'IN_PROGRESS', 'ACHIEVED']) levelValue: string;
  // Nota proporcional 0–100 (Q7, motor auto). Opcional: retrocompat con marcas manuales/legacy
  // que no la envían. El servicio la ignora salvo que source==='auto' (ver saberNumericScoresForCriteria).
  @IsOptional() @IsNumber() numericScore?: number;
}
export class BulkWorkSaberDto {
  @IsString() workId: string;
  @IsIn(['activity', 'task', 'test']) workType: string;
  @IsString() studentId: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => WorkSaberMarkDto) marks: WorkSaberMarkDto[];
}
