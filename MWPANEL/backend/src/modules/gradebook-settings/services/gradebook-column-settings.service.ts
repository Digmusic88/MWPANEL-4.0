import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { GradebookColumnSettings, GradebookColumnType } from '../entities/gradebook-column-settings.entity';
import { UpsertColumnSettingsDto } from '../dto/gradebook-column-settings.dto';

@Injectable()
export class GradebookColumnSettingsService {
  constructor(
    @InjectRepository(GradebookColumnSettings)
    private readonly repo: Repository<GradebookColumnSettings>,
  ) {}

  async getForColumns(
    teacherId: string,
    columns: { columnType: GradebookColumnType; columnId: string }[],
  ): Promise<Map<string, GradebookColumnSettings>> {
    const ids = columns.map((c) => c.columnId);
    const rows = ids.length
      ? await this.repo.find({ where: { teacherId, columnId: In(ids) }, relations: ['valueTemplate'] })
      : [];
    const map = new Map<string, GradebookColumnSettings>();
    const wanted = new Set(columns.map((c) => `${c.columnType}:${c.columnId}`));
    for (const row of rows) {
      const key = `${row.columnType}:${row.columnId}`;
      if (wanted.has(key)) map.set(key, row);
    }
    return map;
  }

  async upsert(
    teacherId: string,
    columnType: GradebookColumnType,
    columnId: string,
    dto: UpsertColumnSettingsDto,
  ): Promise<GradebookColumnSettings> {
    const existing = await this.repo.findOne({ where: { teacherId, columnType, columnId } });
    if (existing) {
      Object.assign(existing, dto);
      return this.repo.save(existing);
    }
    const row = this.repo.create({ teacherId, columnType, columnId, colorRanges: dto.colorRanges ?? null, valueTemplateId: dto.valueTemplateId ?? null });
    return this.repo.save(row);
  }
}
