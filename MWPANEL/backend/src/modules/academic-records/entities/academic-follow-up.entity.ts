import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum AcademicFollowUpType { PENDING_SUBJECT = 'pending_subject', RECOVERY_PLAN = 'recovery_plan', ORDINARY_CALL = 'ordinary_call', EXTRAORDINARY_CALL = 'extraordinary_call' }
export enum AcademicFollowUpStatus { OPEN = 'open', IN_PROGRESS = 'in_progress', ASSESSED = 'assessed', PASSED = 'passed', NOT_PASSED = 'not_passed', CANCELLED = 'cancelled' }

@Entity('academic_follow_ups')
export class AcademicFollowUp {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') studentId: string;
  @Column('uuid') academicYearId: string;
  @Column('uuid', { nullable: true }) subjectAssignmentId: string | null;
  @Column({ type: 'enum', enum: AcademicFollowUpType }) type: AcademicFollowUpType;
  @Column({ type: 'enum', enum: AcademicFollowUpStatus, default: AcademicFollowUpStatus.OPEN }) status: AcademicFollowUpStatus;
  @Column({ type: 'varchar', length: 200 }) subjectName: string;
  @Column({ type: 'jsonb', nullable: true }) plan: { objectives?: string[]; criteriaIds?: string[]; actions?: string[]; responsibleUserIds?: string[]; reviewDates?: string[] } | null;
  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true }) internalResult: number | null;
  @Column({ type: 'varchar', length: 10, nullable: true }) officialResult: string | null;
  @Column({ type: 'boolean', default: false }) notPresented: boolean;
  @Column({ type: 'date', nullable: true }) dueDate: Date | null;
  @Column({ type: 'timestamp', nullable: true }) assessedAt: Date | null;
  @Column({ type: 'text', nullable: true }) notes: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

export enum AcademicProcedureType { GRADE_APPEAL = 'grade_appeal', PROMOTION_APPEAL = 'promotion_appeal', RECTIFICATION = 'rectification', SUPPORT_MEASURE = 'support_measure', TRANSFER = 'transfer' }
export enum AcademicProcedureStatus { FILED = 'filed', EVIDENCE = 'evidence', UNDER_REVIEW = 'under_review', RESOLVED = 'resolved', NOTIFIED = 'notified', CLOSED = 'closed' }

@Entity('academic_procedures')
export class AcademicProcedure {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') studentId: string;
  @Column('uuid', { nullable: true }) academicYearId: string | null;
  @Column('uuid', { nullable: true }) academicRecordId: string | null;
  @Column({ type: 'enum', enum: AcademicProcedureType }) type: AcademicProcedureType;
  @Column({ type: 'enum', enum: AcademicProcedureStatus, default: AcademicProcedureStatus.FILED }) status: AcademicProcedureStatus;
  @Column({ type: 'varchar', length: 60, unique: true }) reference: string;
  @Column({ type: 'timestamp' }) filedAt: Date;
  @Column({ type: 'timestamp', nullable: true }) deadlineAt: Date | null;
  @Column({ type: 'text' }) request: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) evidence: Array<{ id: string; title: string; url?: string; addedAt: string; addedByUserId: string }>;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) reviews: Array<{ body: string; authorUserId: string; role: string; createdAt: string }>;
  @Column({ type: 'text', nullable: true }) resolution: string | null;
  @Column({ type: 'varchar', length: 30, nullable: true }) outcome: string | null;
  @Column({ type: 'timestamp', nullable: true }) resolvedAt: Date | null;
  @Column('uuid', { nullable: true }) resolvedByUserId: string | null;
  @Column({ type: 'timestamp', nullable: true }) notifiedAt: Date | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) notificationAcknowledgement: string | null;
  @Column({ type: 'text', nullable: true }) diligence: string | null;
  @Column({ type: 'timestamp', nullable: true }) closedAt: Date | null;
  @Column('uuid', { nullable: true }) closedByUserId: string | null;
  @Column({ type: 'text', nullable: true }) closureReason: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
