import { IsString, IsArray, ValidateNested, IsNumber, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class ValueRangeDto {
  @IsNumber() min: number;
  @IsNumber() max: number;
  @IsString() label: string;
  @IsOptional() @IsString() icon?: string;
}

export class CreateValueTemplateDto {
  @IsString() name: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ValueRangeDto) ranges: ValueRangeDto[];
}

export class UpdateValueTemplateDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ValueRangeDto) ranges?: ValueRangeDto[];
}
