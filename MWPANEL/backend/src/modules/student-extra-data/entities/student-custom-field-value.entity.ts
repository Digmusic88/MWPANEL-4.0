import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, Unique } from 'typeorm';
import { Student } from '../../students/entities/student.entity';
import { CustomFieldDefinition } from './custom-field-definition.entity';

@Entity('student_custom_field_values')
@Unique('UQ_scfv_student_field', ['studentId', 'fieldDefinitionId'])
export class StudentCustomFieldValue {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column('uuid') studentId: string;
  @ManyToOne(() => Student, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'studentId' }) student: Student;

  @Column('uuid') fieldDefinitionId: string;
  @ManyToOne(() => CustomFieldDefinition, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'fieldDefinitionId' })
  fieldDefinition: CustomFieldDefinition;

  @Column({ type: 'text', nullable: true }) value: string | null;
  @Column({ type: 'uuid', nullable: true }) updatedBy: string | null;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
