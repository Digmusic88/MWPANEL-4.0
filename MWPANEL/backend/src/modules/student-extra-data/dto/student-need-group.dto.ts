import { IsString, IsOptional, IsUUID, IsBoolean, IsArray } from 'class-validator';

export class CreateNeedGroupDto {
  @IsString() name: string;
  @IsOptional() @IsString() description?: string;
  @IsUUID() academicYearId: string;
}

export class UpdateNeedGroupDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AddNeedGroupMembersDto {
  @IsArray() @IsUUID('4', { each: true }) studentIds: string[];
}
