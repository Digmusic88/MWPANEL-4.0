import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateRubricDto } from './create-rubric.dto';

export class UpdateRubricDto extends PartialType(
  OmitType(CreateRubricDto, ['teacherId'] as const),
) {}
