import { IsString, IsOptional, IsEnum, IsBoolean, IsInt, IsArray } from 'class-validator';
import { CustomFieldDataType } from '../entities/custom-field-definition.entity';

export class CreateCustomFieldDefinitionDto {
  @IsString() key: string;
  @IsString() name: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(CustomFieldDataType) dataType?: CustomFieldDataType;
  @IsOptional() @IsArray() options?: string[];
  @IsOptional() @IsBoolean() isSensitive?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
}

export class UpdateCustomFieldDefinitionDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(CustomFieldDataType) dataType?: CustomFieldDataType;
  @IsOptional() @IsArray() options?: string[];
  @IsOptional() @IsBoolean() isSensitive?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
