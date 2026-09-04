import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Student } from '../../students/entities/student.entity';
import { LessonResourceQuiz } from './lesson-resource-quiz.entity';

@Entity('lesson_quiz_attempts')
export class LessonQuizAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'quiz_id', type: 'uuid' })
  quizId: string;

  @ManyToOne(() => LessonResourceQuiz, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'quiz_id' })
  quiz: LessonResourceQuiz;

  @Column({ name: 'task_id', type: 'uuid', nullable: true })
  taskId?: string | null;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ type: 'jsonb', nullable: true })
  answers?: Record<string, unknown> | null;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  @Column({ name: 'media_started_at', type: 'timestamptz', nullable: true })
  mediaStartedAt?: Date | null;

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt?: Date | null;

  @Column({ type: 'decimal', precision: 8, scale: 2, nullable: true })
  score?: number | null;

  @Column({ name: 'max_score', type: 'decimal', precision: 8, scale: 2, nullable: true })
  maxScore?: number | null;

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  percentage?: number | null;

  @Column({ name: 'duration_seconds', type: 'int', nullable: true })
  durationSeconds?: number | null;

  @Column({ name: 'media_watched_seconds', type: 'int', default: 0 })
  mediaWatchedSeconds: number;

  @Column({ name: 'media_duration_seconds', type: 'int', nullable: true })
  mediaDurationSeconds?: number | null;

  @Column({ name: 'pause_count', type: 'int', default: 0 })
  pauseCount: number;

  @Column({ name: 'seek_forward_seconds', type: 'int', default: 0 })
  seekForwardSeconds: number;

  @Column({ name: 'focus_loss_count', type: 'int', default: 0 })
  focusLossCount: number;

  @Column({ name: 'max_playback_rate', type: 'decimal', precision: 4, scale: 2, default: 1 })
  maxPlaybackRate: number;

  @Column({ name: 'anomaly_flags', type: 'text', array: true, default: () => "'{}'::text[]" })
  anomalyFlags: string[];

  @Column({ name: 'telemetry_version', type: 'int', default: 1 })
  telemetryVersion: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
