import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export interface ValueRange {
  min: number;
  max: number;
  label: string;
  icon?: string;
}

@Entity('teacher_value_templates')
export class TeacherValueTemplate {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column('uuid') teacherId: string;
  @Column({ type: 'varchar', length: 255 }) name: string;
  @Column({ type: 'jsonb' }) ranges: ValueRange[];

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
