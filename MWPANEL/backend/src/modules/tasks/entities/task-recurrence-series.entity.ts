import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Teacher } from '../../teachers/entities/teacher.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';

export enum TaskRecurrenceFrequency {
  DAILY_WEEKDAYS = 'daily_weekdays', // Diaria, de lunes a viernes
  WEEKLY = 'weekly',                 // Semanal
  BIWEEKLY = 'biweekly',             // Quincenal
  MONTHLY = 'monthly',               // Mensual
}

@Entity('task_recurrence_series')
export class TaskRecurrenceSeries {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  teacherId: string;

  @ManyToOne(() => Teacher)
  @JoinColumn({ name: 'teacherId' })
  teacher: Teacher;

  @Column({ type: 'uuid' })
  subjectAssignmentId: string;

  @ManyToOne(() => SubjectAssignment)
  @JoinColumn({ name: 'subjectAssignmentId' })
  subjectAssignment: SubjectAssignment;

  @Column({ type: 'varchar', length: 20 })
  frequency: TaskRecurrenceFrequency;

  @Column({ type: 'timestamp' })
  startDate: Date;

  @Column({ type: 'timestamp' })
  endDate: Date;

  @CreateDateColumn()
  createdAt: Date;
}
