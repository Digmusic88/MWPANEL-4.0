import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
} from 'typeorm';
import { SubjectAssignment } from './subject-assignment.entity';
import { Classroom } from './classroom.entity';
import { TimeSlot } from './time-slot.entity';
import { AcademicYear } from './academic-year.entity';

export enum DayOfWeek {
  MONDAY = 1,
  TUESDAY = 2,
  WEDNESDAY = 3,
  THURSDAY = 4,
  FRIDAY = 5,
}

export enum ScheduleRecurrenceType {
  WEEKLY = 'weekly',
  ALTERNATING = 'alternating',
  FORTNIGHTLY = 'fortnightly',
  ONE_OFF = 'one_off',
}

@Entity('schedule_sessions')
export class ScheduleSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => SubjectAssignment, { nullable: false })
  subjectAssignment: SubjectAssignment;

  @ManyToOne(() => Classroom, { nullable: false })
  classroom: Classroom;

  @ManyToOne(() => TimeSlot, { nullable: true })
  timeSlot: TimeSlot | null;

  /** Canonical wall-clock interval. timeSlot is only a legacy/grid anchor. */
  @Column({ type: 'time' })
  startTime: string;

  @Column({ type: 'time' })
  endTime: string;

  @Column({
    type: 'enum',
    enum: DayOfWeek,
  })
  dayOfWeek: DayOfWeek;

  @ManyToOne(() => AcademicYear, { nullable: false })
  academicYear: AcademicYear;

  @Column({ type: 'date' })
  startDate: Date;

  @Column({ type: 'date' })
  endDate: Date;

  @Column({ default: true })
  isActive: boolean;

  @Column({
    type: 'varchar',
    length: 24,
    default: ScheduleRecurrenceType.WEEKLY,
  })
  recurrenceType: ScheduleRecurrenceType;

  @Column({ type: 'varchar', length: 1, nullable: true })
  weekParity: 'A' | 'B' | null;

  @Column({ type: 'date', nullable: true })
  recurrenceAnchorDate: string | null;

  @Column({ type: 'date', nullable: true })
  occurrenceDate: string | null;

  @Column({ type: 'varchar', length: 64, default: 'Europe/Madrid' })
  timezone: string;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'draft' | 'active' | 'cancelled' | 'completed' | 'archived';

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column('text', { nullable: true })
  notes: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
