import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  OneToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Teacher } from './teacher.entity';

// Separate table (NOT a column on `teachers`) to keep the public.teachers
// contract with Secretaría intact — see /opt/mw-secretaria/docs/CONTRATO_MWPANEL.md
@Entity('teacher_settings')
export class TeacherSettings {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', unique: true })
  teacherId: string;

  @OneToOne(() => Teacher, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'teacherId' })
  teacher: Teacher;

  // Whole settings object stored as jsonb so any field the frontend sends
  // (notifications/calendar/officeHours/evaluation, and future tabs) is
  // preserved without further migrations.
  @Column({ type: 'jsonb', default: {} })
  settings: Record<string, any>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
