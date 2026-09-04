import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { LessonResourceQuiz } from './lesson-resource-quiz.entity';

export enum LessonQuizQuestionType {
  SINGLE_CHOICE = 'single_choice',
  MULTIPLE_CHOICE = 'multiple_choice',
  TRUE_FALSE = 'true_false',
  FILL_BLANK = 'fill_blank',
  MATCHING = 'matching',
  ORDERING = 'ordering',
  IMAGE_HOTSPOT = 'image_hotspot',
}

@Entity('lesson_quiz_questions')
export class LessonQuizQuestion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'quiz_id', type: 'uuid' })
  quizId: string;

  @ManyToOne(() => LessonResourceQuiz, (quiz) => quiz.questions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'quiz_id' })
  quiz: LessonResourceQuiz;

  @Column({
    type: 'enum',
    enum: LessonQuizQuestionType,
    enumName: 'lesson_quiz_question_type_enum',
  })
  type: LessonQuizQuestionType;

  @Column({ type: 'text' })
  prompt: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  options: Record<string, unknown>;

  @Column({ name: 'correct_answer', type: 'jsonb', select: false })
  correctAnswer: unknown;

  @Column({ type: 'text', nullable: true })
  explanation?: string | null;

  @Column({ type: 'decimal', precision: 7, scale: 2, default: 1 })
  points: number;

  @Column({ name: 'order_index', type: 'int', default: 0 })
  orderIndex: number;

  @Column({ name: 'ignore_accents', default: true })
  ignoreAccents: boolean;

  @Column({ name: 'case_sensitive', default: false })
  caseSensitive: boolean;
}
