import { IsArray, IsString, IsOptional, IsNumber, ArrayUnique, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class ReplaceRubricCriterionLinksDto {
  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  basicKnowledgeIds: string[];
}

export class SuggestRubricCriterionKnowledgeDto {
  @IsString()
  subjectId: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class SuggestRubricDto {
  @IsString()
  subjectId: string;
}

export class RubricLinkEntryDto {
  @IsString()
  rubricCriterionId: string;

  @IsArray()
  @IsString({ each: true })
  @ArrayUnique()
  basicKnowledgeIds: string[];
}

export class RubricCriterionWeightDto {
  @IsString()
  rubricCriterionId: string;

  @IsNumber()
  weight: number;
}

export class ReplaceRubricLinksDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RubricLinkEntryDto)
  links: RubricLinkEntryDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RubricCriterionWeightDto)
  weights?: RubricCriterionWeightDto[];
}
