import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CustomFieldDefinition, CustomFieldDataType } from '../entities/custom-field-definition.entity';
import { CreateCustomFieldDefinitionDto, UpdateCustomFieldDefinitionDto } from '../dto/custom-field-definition.dto';

@Injectable()
export class CustomFieldDefinitionService {
  constructor(
    @InjectRepository(CustomFieldDefinition)
    private readonly repo: Repository<CustomFieldDefinition>,
  ) {}

  list(onlyActive = false): Promise<CustomFieldDefinition[]> {
    return this.repo.find({
      where: onlyActive ? { isActive: true } : {},
      order: { sortOrder: 'ASC' },
    });
  }

  create(dto: CreateCustomFieldDefinitionDto): Promise<CustomFieldDefinition> {
    const row = this.repo.create({
      ...dto,
      dataType: dto.dataType ?? CustomFieldDataType.TEXT,
      options: dto.options ?? null,
      description: dto.description ?? null,
    });
    return this.repo.save(row);
  }

  async update(id: string, dto: UpdateCustomFieldDefinitionDto): Promise<CustomFieldDefinition> {
    const row = await this.repo.findOneOrFail({ where: { id } });
    Object.assign(row, dto);
    return this.repo.save(row);
  }

  async remove(id: string): Promise<void> {
    await this.repo.delete(id);
  }
}
