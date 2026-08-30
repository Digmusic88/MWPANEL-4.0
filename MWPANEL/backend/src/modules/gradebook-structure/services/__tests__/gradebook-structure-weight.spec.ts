import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { UpdateTabDto, UpdateCategoryDto } from '../../dto/gradebook-structure.dto';

describe('UpdateTabDto / UpdateCategoryDto — campo weight', () => {
  it('UpdateTabDto acepta weight numérico', async () => {
    const dto = plainToInstance(UpdateTabDto, { weight: 45.5 });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('UpdateTabDto acepta weight null (vaciar el peso)', async () => {
    const dto = plainToInstance(UpdateTabDto, { weight: null });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('UpdateCategoryDto acepta weight numérico', async () => {
    const dto = plainToInstance(UpdateCategoryDto, { weight: 20 });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('UpdateCategoryDto rechaza weight no numérico', async () => {
    const dto = plainToInstance(UpdateCategoryDto, { weight: 'no-es-un-numero' as any });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});
