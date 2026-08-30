import { Column, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('ai_usage_daily')
@Unique('UQ_ai_usage_daily_user_date', ['userId', 'usageDate'])
export class AiUsageDaily {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'date' })
  usageDate: string;

  @Column({ type: 'int', default: 0 })
  requestCount: number;

  @Column({ type: 'int', default: 0 })
  successfulRequests: number;

  @Column({ type: 'bigint', default: 0 })
  totalResponseTimeMs: string;

  @Column({ type: 'timestamptz', nullable: true })
  lastUsedAt: Date | null;
}
