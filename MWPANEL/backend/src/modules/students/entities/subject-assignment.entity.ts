import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  ManyToMany,
  JoinColumn,
  JoinTable,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Teacher } from '../../teachers/entities/teacher.entity';
import { Subject } from './subject.entity';
import { ClassGroup } from './class-group.entity';
import { AcademicYear } from './academic-year.entity';
import { Student } from './student.entity';

@Entity('subject_assignments')
export class SubjectAssignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  teacherId: string;

  @ManyToOne(() => Teacher)
  @JoinColumn({ name: 'teacherId' })
  teacher: Teacher;

  @Column({ type: 'uuid' })
  subjectId: string;

  @ManyToOne(() => Subject)
  @JoinColumn({ name: 'subjectId' })
  subject: Subject;

  // Campo legacy - mantener para compatibilidad backward
  @Column({ type: 'uuid', nullable: true })
  classGroupId: string;

  // Relacion legacy Many-to-One (deprecated, usar classGroups)
  @ManyToOne(() => ClassGroup)
  @JoinColumn({ name: 'classGroupId' })
  classGroup: ClassGroup;

  // Nueva relacion Many-to-Many para multiples grupos
  @ManyToMany(() => ClassGroup, { eager: false })
  @JoinTable({
    name: 'subject_assignment_class_groups',
    joinColumn: {
      name: 'subjectAssignmentId',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'classGroupId',
      referencedColumnName: 'id',
    },
  })
  classGroups: ClassGroup[];

  // B1: nombre de la agrupación flexible (null = asignación normal de grupo base)
  @Column({ type: 'varchar', length: 160, nullable: true })
  name: string | null;

  // B1: membresía explícita de alumnos (override aditivo del grupo base)
  @ManyToMany(() => Student, { eager: false })
  @JoinTable({
    name: 'subject_assignment_students',
    joinColumn: { name: 'subjectAssignmentId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'studentId', referencedColumnName: 'id' },
  })
  students: Student[];

  @Column({ type: 'uuid' })
  academicYearId: string;

  @ManyToOne(() => AcademicYear)
  @JoinColumn({ name: 'academicYearId' })
  academicYear: AcademicYear;

  @Column({ type: 'int', default: 0 })
  weeklyHours: number;

  @Column({ type: 'text', nullable: true })
  notes: string;

  // Organización académica: autorización de la que nació el grupo. Los
  // registros legacy quedan sin vínculo y conservan íntegramente su id.
  @Column({ type: 'uuid', nullable: true })
  teachingAssignmentId: string | null;

  @Column({ type: 'varchar', length: 24, default: 'legacy' })
  organizationStatus: 'legacy' | 'draft' | 'active' | 'finalized' | 'archived';

  @Column({ type: 'date', nullable: true })
  validFrom: string | null;

  @Column({ type: 'date', nullable: true })
  validTo: string | null;

  @Column({ type: 'int', default: 1 })
  organizationVersion: number;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
