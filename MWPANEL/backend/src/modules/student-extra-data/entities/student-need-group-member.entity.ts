import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, Unique } from 'typeorm';
import { Student } from '../../students/entities/student.entity';
import { StudentNeedGroup } from './student-need-group.entity';

@Entity('student_need_group_members')
@Unique('UQ_sngm_group_student', ['needGroupId', 'studentId'])
export class StudentNeedGroupMember {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column('uuid') needGroupId: string;
  @ManyToOne(() => StudentNeedGroup, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'needGroupId' })
  needGroup: StudentNeedGroup;

  @Column('uuid') studentId: string;
  @ManyToOne(() => Student, { onDelete: 'CASCADE' }) @JoinColumn({ name: 'studentId' }) student: Student;

  @Column({ type: 'uuid', nullable: true }) assignedBy: string | null;

  @CreateDateColumn() assignedAt: Date;
}
