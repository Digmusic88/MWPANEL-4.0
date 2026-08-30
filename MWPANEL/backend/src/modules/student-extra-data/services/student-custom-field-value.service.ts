import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StudentCustomFieldValue } from '../entities/student-custom-field-value.entity';
import { CustomFieldDefinitionService } from './custom-field-definition.service';
import { Student } from '../../students/entities/student.entity';
import { ClassGroup } from '../../students/entities/class-group.entity';
import { FieldValueEntryDto } from '../dto/student-custom-field-value.dto';

export interface StudentFieldValueView {
  fieldDefinitionId: string;
  key: string;
  name: string;
  dataType: string;
  isSensitive: boolean;
  value: string | null;
}

@Injectable()
export class StudentCustomFieldValueService {
  constructor(
    @InjectRepository(StudentCustomFieldValue)
    private readonly valueRepo: Repository<StudentCustomFieldValue>,
    private readonly definitionService: CustomFieldDefinitionService,
    @InjectRepository(Student) private readonly studentRepo: Repository<Student>,
    @InjectRepository(ClassGroup) private readonly classGroupRepo: Repository<ClassGroup>,
  ) {}

  async listForStudent(studentId: string): Promise<StudentFieldValueView[]> {
    const definitions = await this.definitionService.list(true);
    const values = await this.valueRepo.find({ where: { studentId } });
    const valueByField = new Map(values.map((v) => [v.fieldDefinitionId, v.value]));
    return definitions.map((def) => ({
      fieldDefinitionId: def.id,
      key: def.key,
      name: def.name,
      dataType: def.dataType,
      isSensitive: def.isSensitive,
      value: valueByField.has(def.id) ? valueByField.get(def.id)! : null,
    }));
  }

  async upsertValues(studentId: string, entries: FieldValueEntryDto[], updatedBy: string): Promise<void> {
    for (const entry of entries) {
      const existing = await this.valueRepo.findOne({ where: { studentId, fieldDefinitionId: entry.fieldDefinitionId } });
      if (existing) {
        existing.value = entry.value ?? null;
        existing.updatedBy = updatedBy;
        await this.valueRepo.save(existing);
      } else {
        const row = this.valueRepo.create({
          studentId,
          fieldDefinitionId: entry.fieldDefinitionId,
          value: entry.value ?? null,
          updatedBy,
        });
        await this.valueRepo.save(row);
      }
    }
  }

  async listForClassGroup(classGroupId: string) {
    const classGroup = await this.classGroupRepo.findOne({
      where: { id: classGroupId },
      relations: ['students', 'students.user', 'students.user.profile'],
    });
    const definitions = await this.definitionService.list(true);
    const students = classGroup?.students ?? [];
    const studentIds = students.map((s) => s.id);
    const values = studentIds.length
      ? await this.valueRepo.find({ where: studentIds.map((id) => ({ studentId: id })) as any })
      : [];
    const valuesByStudent: Record<string, Record<string, string | null>> = {};
    for (const s of students) valuesByStudent[s.id] = {};
    for (const v of values) {
      if (!valuesByStudent[v.studentId]) valuesByStudent[v.studentId] = {};
      valuesByStudent[v.studentId][v.fieldDefinitionId] = v.value;
    }
    return {
      students: students.map((s) => ({
        id: s.id,
        fullName: (s as any).user?.profile?.fullName ?? (s as any).user?.email ?? s.enrollmentNumber,
        enrollmentNumber: s.enrollmentNumber,
      })),
      definitions,
      valuesByStudent,
    };
  }
}
