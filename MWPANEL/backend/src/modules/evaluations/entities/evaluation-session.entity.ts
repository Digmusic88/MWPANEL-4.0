import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum EvaluationSessionStatus { DRAFT = 'draft', CONVENED = 'convened', IN_PROGRESS = 'in_progress', PENDING_SIGNATURES = 'pending_signatures', CLOSED = 'closed' }

export interface SessionAttendee { userId: string; name: string; role: string; attended: boolean }
export interface SessionAgreement { id: string; text: string; responsibleUserId?: string; dueDate?: string }
export interface SessionDecision { studentId: string; decision: 'promote' | 'repeat' | 'title' | 'not_title' | 'continue'; motivation: string; pendingSubjects?: string[]; supportPlan?: string }
export interface SessionSignature { userId: string; name: string; role: string; signedAt: string; documentHash: string }
export interface SessionContribution { id: string; userId: string; name: string; body: string; createdAt: string }

@Entity('evaluation_sessions')
@Index(['evaluationPeriodId', 'classGroupId'], { unique: true })
export class EvaluationSession {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') evaluationPeriodId: string;
  @Column('uuid') academicYearId: string;
  @Column('uuid') classGroupId: string;
  @Column({ type: 'varchar', length: 200 }) title: string;
  @Column({ type: 'timestamp', nullable: true }) scheduledAt: Date | null;
  @Column({ type: 'varchar', length: 30, default: EvaluationSessionStatus.DRAFT }) status: EvaluationSessionStatus;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) attendees: SessionAttendee[];
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) agreements: SessionAgreement[];
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) decisions: SessionDecision[];
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) signatures: SessionSignature[];
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) contributions: SessionContribution[];
  @Column({ type: 'text', nullable: true }) minutes: string | null;
  @Column({ type: 'varchar', length: 64, nullable: true }) minutesHash: string | null;
  @Column({ type: 'uuid', nullable: true }) directorApprovedByUserId: string | null;
  @Column({ type: 'timestamp', nullable: true }) directorApprovedAt: Date | null;
  @Column({ type: 'timestamp', nullable: true }) closedAt: Date | null;
  @Column({ type: 'text', nullable: true }) closureReason: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
