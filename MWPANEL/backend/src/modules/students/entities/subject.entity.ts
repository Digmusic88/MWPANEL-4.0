import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Course } from './course.entity';

@Entity('subjects')
export class Subject {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  code: string;

  @Column({ type: 'int', default: 0 })
  weeklyHours: number;

  @Column({ type: 'text', nullable: true })
  description: string;

  /**
   * Accent colour chosen by administration for every visual representation of
   * this catalogue subject.  It intentionally lives on Subject (the source of
   * truth) instead of being copied into teacher/student schedules.
   */
  @Column({ type: 'varchar', length: 7, nullable: true })
  color: string | null;

  @Column({ type: 'uuid', nullable: true })
  courseId: string;

  @ManyToOne(() => Course, course => course.subjects)
  @JoinColumn({ name: 'courseId' })
  course: Course;
}
