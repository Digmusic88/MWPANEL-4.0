import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { GroupTeacherRole } from '../academic-organization.types';

@Entity('subject_group_teachers')
@Index(['teacherId', 'effectiveFrom', 'effectiveTo'])
export class SubjectGroupTeacher {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  subjectAssignmentId: string;

  @Column({ type: 'uuid' })
  teacherId: string;

  @Column({ type: 'varchar', length: 24, default: GroupTeacherRole.PRIMARY })
  role: GroupTeacherRole;

  @Column({ type: 'date' })
  effectiveFrom: string;

  @Column({ type: 'date', nullable: true })
  effectiveTo: string | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'active' | 'ended' | 'revoked';

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
