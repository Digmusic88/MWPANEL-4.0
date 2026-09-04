import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

@Entity('academic_audit_contexts')
@Index(['correlationId'])
@Index(['studentId', 'createdAt'])
export class AcademicAuditContext {
  @PrimaryColumn({ type: 'uuid' })
  auditLogId: string;

  @Column({ type: 'varchar', length: 32, nullable: true })
  actorRole: string | null;

  @Column({ type: 'date', nullable: true })
  effectiveAt: string | null;

  @Column({ type: 'uuid' })
  correlationId: string;

  @Column({ type: 'varchar', length: 20, default: 'success' })
  result: 'success' | 'rejected' | 'failed' | 'pending_approval';

  @Column({ type: 'varchar', length: 48, default: 'mw_panel' })
  origin: string;

  @Column({ type: 'uuid', nullable: true })
  studentId: string | null;

  @Column({ type: 'uuid', nullable: true })
  subjectAssignmentId: string | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
