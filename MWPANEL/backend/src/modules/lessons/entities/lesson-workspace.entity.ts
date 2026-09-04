import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { Subject } from '../../students/entities/subject.entity';
import { AcademicYear } from '../../students/entities/academic-year.entity';
import { User } from '../../users/entities/user.entity';
import { LessonFolder } from './lesson-folder.entity';

@Entity('lesson_workspaces')
export class LessonWorkspace {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'subject_assignment_id', nullable: true })
  subjectAssignmentId: string | null;

  @Column({ name: 'owner_user_id', type: 'uuid', nullable: true })
  ownerUserId: string | null;

  @Column({ name: 'subject_id', type: 'uuid', nullable: true })
  historicalSubjectId: string | null;

  @Column({ name: 'academic_year_id', type: 'uuid', nullable: true })
  historicalAcademicYearId: string | null;

  @Column({ name: 'is_historical', default: false })
  isHistorical: boolean;

  @Column({ length: 255, nullable: true })
  name?: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ name: 'header_drive_file_id', nullable: true })
  headerDriveFileId?: string;

  @Column({ name: 'header_mime_type', nullable: true })
  headerMimeType?: string;

  @Column({ name: 'drive_folder_id', nullable: true })
  driveFolderId?: string;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ name: 'is_archived', default: false })
  isArchived: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  // Relaciones
  @ManyToOne(() => SubjectAssignment, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subject_assignment_id' })
  subjectAssignment: SubjectAssignment;

  @ManyToOne(() => User, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'owner_user_id' })
  ownerUser: User;

  @ManyToOne(() => Subject, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'subject_id' })
  historicalSubject: Subject;

  @ManyToOne(() => AcademicYear, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'academic_year_id' })
  historicalAcademicYear: AcademicYear;

  @OneToMany(() => LessonFolder, folder => folder.workspace)
  folders: LessonFolder[];

  // Computed properties
  get teacherId(): string {
    return this.subjectAssignment?.teacherId;
  }

  get subjectId(): string {
    return this.subjectAssignment?.subjectId || this.historicalSubjectId;
  }

  get classGroupId(): string {
    return this.subjectAssignment?.classGroupId;
  }

  get academicYearId(): string {
    return this.subjectAssignment?.academicYearId || this.historicalAcademicYearId;
  }

  // Propiedades virtuales para exponer datos anidados
  get subject() {
    return this.subjectAssignment?.subject || this.historicalSubject;
  }

  get classGroup() {
    return this.subjectAssignment?.classGroup;
  }

  get teacher() {
    const teacher = this.subjectAssignment?.teacher;
    if (!teacher && this.ownerUser) {
      const ownerProfile = this.ownerUser.profile;
      return {
        id: this.ownerUser.id,
        name: ownerProfile
          ? `${ownerProfile.firstName} ${ownerProfile.lastName}`.trim()
          : this.ownerUser.email,
        email: this.ownerUser.email || '',
        profile: ownerProfile,
      };
    }
    if (!teacher) return null;
    
    const teacherProfile = teacher.user?.profile;
    return {
      id: teacher.id,
      name: teacherProfile ? `${teacherProfile.firstName} ${teacherProfile.lastName}` : 'Sin nombre',
      email: teacher.user?.email || '',
      profile: teacherProfile
    };
  }

  get academicYear() {
    return this.subjectAssignment?.academicYear || this.historicalAcademicYear;
  }

  // Estadísticas calculadas
  get stats() {
    if (!this.folders) return null;
    
    const activeFolders = this.folders.filter(folder => folder.isActive);
    const totalFolders = activeFolders.length;
    const totalResources = activeFolders.reduce((sum, folder) =>
      sum + (folder.resources?.filter(resource => resource.isActive).length || 0), 0
    );
    
    // Contar recursos por tipo
    const resourcesByType = {};
    activeFolders.forEach(folder => {
      if (folder.resources) {
        folder.resources.filter(resource => resource.isActive).forEach(resource => {
          const type = resource.type || 'unknown';
          resourcesByType[type] = (resourcesByType[type] || 0) + 1;
        });
      }
    });

    return {
      totalFolders,
      totalResources,
      resourcesByType
    };
  }
}
