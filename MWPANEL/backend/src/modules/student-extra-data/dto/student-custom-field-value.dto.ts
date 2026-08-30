import { IsArray, ValidateNested, IsUUID, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class FieldValueEntryDto {
  @IsUUID() fieldDefinitionId: string;
  @IsOptional() @IsString() value?: string | null;
}

export class UpsertFieldValuesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => FieldValueEntryDto)
  values: FieldValueEntryDto[];
}
