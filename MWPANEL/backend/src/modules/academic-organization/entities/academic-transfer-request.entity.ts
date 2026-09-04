import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TransferRequestStatus } from '../academic-organization.types';

@Entity('academic_transfer_requests')
@Index(['status', 'academicYearId', 'createdAt'])
@Index(['studentId', 'status'])
export class AcademicTransferRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  studentId: string;

  @Column({ type: 'uuid' })
  targetSubjectAssignmentId: string;

  @Column({ type: 'uuid', array: true, default: '{}' })
  sourceSubjectAssignmentIds: string[];

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'date' })
  effectiveFrom: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'varchar', length: 64 })
  previewHash: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: TransferRequestStatus.PENDING,
  })
  status: TransferRequestStatus;

  @Column({ type: 'uuid' })
  requestedByUserId: string;

  @Column({ type: 'uuid', nullable: true })
  decidedByUserId: string | null;

  @Column({ type: 'text', nullable: true })
  decisionReason: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
