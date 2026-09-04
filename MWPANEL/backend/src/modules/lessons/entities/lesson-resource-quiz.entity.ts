import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { LessonResource } from './lesson-resource.entity';
import { LessonQuizQuestion } from './lesson-quiz-question.entity';

@Entity('lesson_resource_quizzes')
export class LessonResourceQuiz {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'lesson_resource_id', type: 'uuid' })
  lessonResourceId: string;

  @ManyToOne(() => LessonResource, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lesson_resource_id' })
  lessonResource: LessonResource;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text', nullable: true })
  instructions?: string | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ name: 'created_by_id', type: 'uuid' })
  createdById: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by_id' })
  createdBy: User;

  @OneToMany(() => LessonQuizQuestion, (question) => question.quiz, {
    cascade: true,
  })
  questions: LessonQuizQuestion[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
