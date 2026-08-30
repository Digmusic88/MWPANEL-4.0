import { IsString, IsOptional, IsInt, Min, Length, IsIn } from 'class-validator';

export class CreateEventTemplateDto {
  @IsString()
  @Length(1, 255)
  name: string;

  @IsString()
  @Length(1, 50)
  type: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(1)
  defaultDuration: number;

  @IsOptional()
  @IsIn(['weekly', 'monthly', 'yearly'])
  recurrencePattern?: string;
}
