import { IsString, IsOptional, IsIn, IsUUID, IsNumber, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTabDto {
  @IsString() name: string;
}

export class UpdateTabDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() weight?: number | null;
}

export class CreateCategoryDto {
  @IsString() name: string;
}

export class UpdateCategoryDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() weight?: number | null;
}

export class MoveItemDto {
  @IsIn(['activity', 'task']) itemType: 'activity' | 'task';
  @IsUUID() itemId: string;
  @IsUUID() categoryId: string;
}

export class ReorderTabsDto {
  @IsUUID() subjectAssignmentId: string;
  @IsArray() @IsUUID('4', { each: true }) tabIds: string[];
}

export class ReorderCategoriesDto {
  @IsUUID() tabId: string;
  @IsArray() @IsUUID('4', { each: true }) categoryIds: string[];
}

export class MoveCategoryToTabDto {
  @IsUUID() targetTabId: string;
}

export class ReorderItemDto {
  @IsIn(['activity', 'task']) itemType: 'activity' | 'task';
  @IsUUID() itemId: string;
}

export class ReorderItemsDto {
  @IsUUID() categoryId: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReorderItemDto)
  items: ReorderItemDto[];
}
