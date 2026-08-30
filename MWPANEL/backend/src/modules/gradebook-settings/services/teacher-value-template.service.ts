import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TeacherValueTemplate } from '../entities/teacher-value-template.entity';
import { CreateValueTemplateDto, UpdateValueTemplateDto } from '../dto/teacher-value-template.dto';

@Injectable()
export class TeacherValueTemplateService {
  constructor(
    @InjectRepository(TeacherValueTemplate)
    private readonly repo: Repository<TeacherValueTemplate>,
  ) {}

  list(teacherId: string): Promise<TeacherValueTemplate[]> {
    return this.repo.find({ where: { teacherId }, order: { name: 'ASC' } });
  }

  create(teacherId: string, dto: CreateValueTemplateDto): Promise<TeacherValueTemplate> {
    const row = this.repo.create({ teacherId, name: dto.name, ranges: dto.ranges });
    return this.repo.save(row);
  }

  async update(id: string, teacherId: string, dto: UpdateValueTemplateDto): Promise<TeacherValueTemplate> {
    const row = await this.repo.findOne({ where: { id, teacherId } });
    if (!row) throw new NotFoundException('Plantilla no encontrada');
    Object.assign(row, dto);
    return this.repo.save(row);
  }

  async remove(id: string, teacherId: string): Promise<void> {
    await this.repo.delete({ id, teacherId });
  }
}
