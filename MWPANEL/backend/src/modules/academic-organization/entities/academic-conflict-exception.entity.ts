import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ConflictResourceType } from '../academic-organization.types';

@Entity('academic_conflict_exceptions')
@Index(['academicYearId', 'resourceType', 'resourceId', 'validFrom', 'validTo'])
export class AcademicConflictException {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'varchar', length: 16 })
  resourceType: ConflictResourceType;

  @Column({ type: 'uuid' })
  resourceId: string;

  @Column({ type: 'uuid' })
  subjectAssignmentId: string;

  @Column({ type: 'uuid', nullable: true })
  conflictingSubjectAssignmentId: string | null;

  @Column({ type: 'date' })
  validFrom: string;

  @Column({ type: 'date' })
  validTo: string;

  @Column({ type: 'varchar', length: 16, default: 'approved' })
  status: 'approved' | 'revoked' | 'expired';

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'uuid' })
  approvedByUserId: string;

  @Column({ type: 'uuid', nullable: true })
  revokedByUserId: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
