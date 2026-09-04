/**
 * Conversaciones vinculadas a un punto concreto del orden del día.
 * Las respuestas forman un hilo mediante parentCommentId.
 */
import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { StaffMeetingAgenda } from './staff-meeting-agenda.entity';
import { User } from '../../users/entities/user.entity';

@Entity('staff_meeting_agenda_comments')
@Index('IDX_staff_agenda_comments_agenda_created', ['agendaId', 'createdAt'])
@Index('IDX_staff_agenda_comments_parent', ['parentCommentId'])
export class StaffMeetingAgendaComment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  content: string;

  @ManyToOne(() => StaffMeetingAgenda, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'agenda_id' })
  agenda: StaffMeetingAgenda;

  @Column({ name: 'agenda_id', type: 'uuid' })
  agendaId: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'author_id' })
  author: User | null;

  @Column({ name: 'author_id', type: 'uuid', nullable: true })
  authorId: string | null;

  @ManyToOne(() => StaffMeetingAgendaComment, comment => comment.replies, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'parent_comment_id' })
  parentComment: StaffMeetingAgendaComment | null;

  @Column({ name: 'parent_comment_id', type: 'uuid', nullable: true })
  parentCommentId: string | null;

  @OneToMany(() => StaffMeetingAgendaComment, comment => comment.parentComment)
  replies: StaffMeetingAgendaComment[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
