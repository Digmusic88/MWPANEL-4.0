import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, Unique } from 'typeorm';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { Student } from '../../students/entities/student.entity';

export type SubjectTaskLevel = 'verde' | 'naranja' | 'roja';

@Entity('subject_task_records')
@Unique(['subjectAssignmentId', 'studentId', 'date'])
export class SubjectTaskRecord {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column('uuid') subjectAssignmentId: string;
  @ManyToOne(() => SubjectAssignment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subjectAssignmentId' })
  subjectAssignment: SubjectAssignment;

  @Column('uuid') studentId: string;
  @ManyToOne(() => Student, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'studentId' })
  student: Student;

  @Column({ type: 'date' }) date: string;

  @Column({ type: 'varchar', length: 10 }) level: SubjectTaskLevel;

  @Column({ type: 'text', nullable: true }) notes: string | null;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
