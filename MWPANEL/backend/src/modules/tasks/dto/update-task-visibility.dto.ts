import { IsBoolean } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateTaskVisibilityDto {
  @ApiProperty({ description: 'Visible para familias (solo aplica a Test Yourself)' })
  @IsBoolean()
  visibleToFamilies: boolean;
}
