import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, Unique } from 'typeorm';
import { TeacherValueTemplate } from './teacher-value-template.entity';

export type GradebookColumnType = 'activity' | 'task';

export interface ColorRange {
  min: number;
  max: number;
  color: string;
}

@Entity('gradebook_column_settings')
@Unique('UQ_gcs_column', ['columnType', 'columnId', 'teacherId'])
export class GradebookColumnSettings {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column({ type: 'varchar', length: 10 }) columnType: GradebookColumnType;
  @Column('uuid') columnId: string;
  @Column('uuid') teacherId: string;

  @Column({ type: 'jsonb', nullable: true }) colorRanges: ColorRange[] | null;

  @Column({ type: 'uuid', nullable: true }) valueTemplateId: string | null;
  @ManyToOne(() => TeacherValueTemplate, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'valueTemplateId' })
  valueTemplate: TeacherValueTemplate | null;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
