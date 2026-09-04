import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TeachingAssignmentStatus } from '../academic-organization.types';

@Entity('teaching_assignments')
@Index(['teacherId', 'academicYearId', 'status'])
export class TeachingAssignmentAuthorization {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  academicYearId: string;

  @Column({ type: 'uuid' })
  subjectId: string;

  @Column({ type: 'uuid' })
  teacherId: string;

  @Column({ type: 'uuid', nullable: true })
  classGroupId: string | null;

  @Column({ type: 'date' })
  validFrom: string;

  @Column({ type: 'date' })
  validTo: string;

  @Column({
    type: 'varchar',
    length: 24,
    default: TeachingAssignmentStatus.DRAFT,
  })
  status: TeachingAssignmentStatus;

  @Column({ default: false })
  canCreateGroups: boolean;

  @Column({ default: false })
  canManageMemberships: boolean;

  @Column({ default: false })
  canManageSchedule: boolean;

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
