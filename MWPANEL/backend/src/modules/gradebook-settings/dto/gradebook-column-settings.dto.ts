import { IsString, IsArray, ValidateNested, IsNumber, IsOptional, IsUUID, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class ColorRangeDto {
  @IsNumber() min: number;
  @IsNumber() max: number;
  @IsString() color: string;
}

export class UpsertColumnSettingsDto {
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ColorRangeDto) colorRanges?: ColorRangeDto[] | null;
  @IsOptional() @IsUUID() valueTemplateId?: string | null;
}

export class ColumnRefDto {
  @IsIn(['activity', 'task']) columnType: 'activity' | 'task';
  @IsUUID() columnId: string;
}
