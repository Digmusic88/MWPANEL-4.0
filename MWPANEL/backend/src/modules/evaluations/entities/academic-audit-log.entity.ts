import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('academic_audit_logs')
@Index(['entityType', 'entityId', 'createdAt'])
@Index(['academicYearId', 'createdAt'])
export class AcademicAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'bigint', generated: 'increment', unique: true })
  sequence: string;

  @Column({ type: 'varchar', length: 80 })
  entityType: string;

  @Column({ type: 'varchar', length: 120 })
  entityId: string;

  @Column({ type: 'varchar', length: 40 })
  action: string;

  @Column({ type: 'uuid', nullable: true })
  actorUserId: string | null;

  @Column({ type: 'uuid', nullable: true })
  academicYearId: string | null;

  @Column({ type: 'uuid', nullable: true })
  evaluationPeriodId: string | null;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'jsonb', nullable: true })
  previousValue: unknown;

  @Column({ type: 'jsonb', nullable: true })
  newValue: unknown;

  @Column({ type: 'varchar', length: 64, nullable: true })
  previousHash: string | null;

  @Column({ type: 'varchar', length: 64 })
  hash: string;

  @CreateDateColumn()
  createdAt: Date;
}
