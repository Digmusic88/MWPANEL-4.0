import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('academic_outbox_events')
@Index(['status', 'availableAt', 'createdAt'])
export class AcademicOutboxEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 64 })
  aggregateType: string;

  @Column({ type: 'uuid' })
  aggregateId: string;

  @Column({ type: 'varchar', length: 96 })
  eventType: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'varchar', length: 180, unique: true })
  dedupeKey: string;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status: 'pending' | 'processing' | 'processed' | 'failed';

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'timestamptz' })
  availableAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  lastErrorCode: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
