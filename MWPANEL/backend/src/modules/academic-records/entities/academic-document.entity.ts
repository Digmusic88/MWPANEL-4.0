import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum AcademicDocumentType {
  OFFICIAL_RECORD = 'official_record',
  ACADEMIC_HISTORY = 'academic_history',
  ACADEMIC_CERTIFICATE = 'academic_certificate',
  FINAL_STAGE_REPORT = 'final_stage_report',
  TRANSFER_REPORT = 'transfer_report',
  EVALUATION_MINUTES = 'evaluation_minutes',
}

export enum AcademicDocumentStatus { DRAFT = 'draft', PENDING_SIGNATURES = 'pending_signatures', FINAL = 'final', DELIVERED = 'delivered', REVOKED = 'revoked' }

@Entity('academic_documents')
export class AcademicDocument {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'enum', enum: AcademicDocumentType }) type: AcademicDocumentType;
  @Column({ type: 'enum', enum: AcademicDocumentStatus, default: AcademicDocumentStatus.DRAFT }) status: AcademicDocumentStatus;
  @Column('uuid') studentId: string;
  @Column('uuid', { nullable: true }) academicRecordId: string | null;
  @Column('uuid', { nullable: true }) academicYearId: string | null;
  @Column({ type: 'varchar', length: 30 }) schemaVersion: string;
  @Column({ type: 'varchar', length: 50 }) templateVersion: string;
  @Column({ type: 'varchar', length: 255, nullable: true }) curricularRegulation: string | null;
  @Column({ type: 'jsonb' }) snapshot: Record<string, any>;
  @Column({ type: 'varchar', length: 64 }) snapshotHash: string;
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" }) signatures: Array<{ userId: string; name: string; role: string; signedAt: string; documentHash: string }>;
  @Column({ type: 'varchar', length: 255, nullable: true }) pdfFileName: string | null;
  @Column({ type: 'timestamp', nullable: true }) finalizedAt: Date | null;
  @Column('uuid', { nullable: true }) finalizedByUserId: string | null;
  @Column({ type: 'timestamp', nullable: true }) deliveredAt: Date | null;
  @Column('uuid', { nullable: true }) deliveredByUserId: string | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) deliveredTo: string | null;
  @Column({ type: 'text', nullable: true }) deliveryAcknowledgement: string | null;
  @Column({ type: 'text', nullable: true }) revocationReason: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('official_grade_projection_rules')
export class OfficialGradeProjectionRule {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { nullable: true }) academicYearId: string | null;
  @Column({ type: 'varchar', length: 100 }) stagePattern: string;
  @Column({ type: 'varchar', length: 30 }) scaleType: 'qualitative' | 'numeric_0_10';
  @Column({ type: 'jsonb' }) bands: Array<{ min: number; max: number; label: string }>;
  @Column({ type: 'varchar', length: 50 }) version: string;
  @Column({ type: 'boolean', default: true }) isActive: boolean;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
