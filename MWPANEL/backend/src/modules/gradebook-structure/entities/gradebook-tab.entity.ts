import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { GradebookCategory } from './gradebook-category.entity';

export type GradebookTabType = 'evaluation' | 'attendance' | 'afternoon_tasks';

/**
 * NOTA: distinto de `custom_tabs`/CustomTab (carpetas de Test Yourself por
 * profesor, sin jerarquía de columnas). Esta pestaña vive DENTRO de un
 * cuaderno (subjectAssignment) concreto.
 */
@Entity('gradebook_tabs')
export class GradebookTab {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column('uuid') subjectAssignmentId: string;
  @ManyToOne(() => SubjectAssignment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subjectAssignmentId' })
  subjectAssignment: SubjectAssignment;

  @Column({ type: 'varchar', length: 255 }) name: string;
  @Column({ type: 'varchar', length: 20, default: 'evaluation' }) type: GradebookTabType;

  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true }) weight: string | null;

  @Column({ type: 'int', default: 0 }) sortOrder: number;
  @Column({ type: 'boolean', default: false }) isDefault: boolean;
  @Column({ type: 'boolean', default: true }) isDeletable: boolean;

  @OneToMany(() => GradebookCategory, (category) => category.tab)
  categories: GradebookCategory[];

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
