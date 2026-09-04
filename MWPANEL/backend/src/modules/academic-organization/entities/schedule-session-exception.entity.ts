import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ScheduleExceptionType } from '../academic-organization.types';

@Entity('schedule_session_exceptions')
@Index(['scheduleSessionId', 'exceptionDate', 'type'])
export class ScheduleSessionException {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  scheduleSessionId: string;

  @Column({ type: 'date' })
  exceptionDate: string;

  @Column({ type: 'varchar', length: 32 })
  type: ScheduleExceptionType;

  @Column({ type: 'date', nullable: true })
  replacementDate: string | null;

  @Column({ type: 'uuid', nullable: true })
  replacementTimeSlotId: string | null;

  @Column({ type: 'time', nullable: true })
  replacementStartTime: string | null;

  @Column({ type: 'time', nullable: true })
  replacementEndTime: string | null;

  @Column({ type: 'uuid', nullable: true })
  replacementClassroomId: string | null;

  @Column({ type: 'uuid', nullable: true })
  replacementTeacherId: string | null;

  @Column({ type: 'varchar', length: 16, default: 'active' })
  status: 'active' | 'revoked';

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  revokedByUserId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
