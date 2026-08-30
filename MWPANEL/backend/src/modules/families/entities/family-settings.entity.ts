import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  OneToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Family } from '../../users/entities/family.entity';

// Separate table (NOT columns added to `families`) to keep the public.families
// contract intact -- mirrors modules/teachers/entities/teacher-settings.entity.ts.
// Stores the whole FamilySettingsPage.tsx settings object (communication/
// emergencyContact/privacy/childPermissions) as jsonb, upserted/merged by familyId.
@Entity('family_settings')
export class FamilySettings {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', unique: true })
  familyId: string;

  @OneToOne(() => Family, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'familyId' })
  family: Family;

  // Whole settings object stored as jsonb so any field the frontend sends
  // (communication/emergencyContact/privacy/childPermissions, and future tabs)
  // is preserved without further migrations.
  @Column({ type: 'jsonb', default: {} })
  settings: Record<string, any>;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
