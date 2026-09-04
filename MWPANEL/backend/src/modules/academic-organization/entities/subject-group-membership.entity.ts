import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HistoricalMembershipStatus } from '../academic-organization.types';

@Entity('subject_group_memberships')
@Index(['studentId', 'academicYearId', 'effectiveFrom', 'effectiveTo'])
@Index(['subjectAssignmentId', 'effectiveFrom', 'effectiveTo'])
export class SubjectGroupMembership {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  studentId: string;

  @Column({ type: 'uuid' })
  subjectAssignmentId: string;

  /**
   * Materialized subject scope used by the database exclusion constraint.
   * A database trigger derives and validates it from subjectAssignmentId so
   * legacy writers remain compatible while every read has an explicit scope.
   */
  @Column({ type: 'uuid' })
  subjectId: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'date' })
  effectiveFrom: string;

  @Column({ type: 'date', nullable: true })
  effectiveTo: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: HistoricalMembershipStatus.ACTIVE,
  })
  status: HistoricalMembershipStatus;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'varchar', length: 48, default: 'academic_organization' })
  source: string;

  @Column({ type: 'uuid', nullable: true })
  sourceRecordId: string | null;

  @Column({ default: false })
  isInferred: boolean;

  @Column({ type: 'uuid', nullable: true })
  changedByUserId: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  changedByRole: string | null;

  @Column({ type: 'uuid', nullable: true })
  sourceSubjectAssignmentId: string | null;

  @Column({ type: 'uuid', nullable: true })
  destinationSubjectAssignmentId: string | null;

  @Column({ type: 'uuid', nullable: true })
  transferId: string | null;

  @Column({ type: 'uuid', nullable: true })
  conflictExceptionId: string | null;

  @Column({ type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
