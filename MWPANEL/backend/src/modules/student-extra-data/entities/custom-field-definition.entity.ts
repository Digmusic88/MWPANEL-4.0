import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Unique } from 'typeorm';

export enum CustomFieldDataType {
  TEXT = 'text',
  NUMBER = 'number',
  BOOLEAN = 'boolean',
  DATE = 'date',
  SELECT = 'select',
}

@Entity('custom_field_definitions')
@Unique('UQ_custom_field_definitions_key', ['key'])
export class CustomFieldDefinition {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column({ type: 'varchar', length: 100 }) key: string;
  @Column({ type: 'varchar', length: 255 }) name: string;
  @Column({ type: 'text', nullable: true }) description: string | null;

  @Column({ type: 'varchar', length: 20, default: CustomFieldDataType.TEXT })
  dataType: CustomFieldDataType;

  @Column({ type: 'jsonb', nullable: true }) options: string[] | null;

  @Column({ type: 'boolean', default: false }) isSensitive: boolean;
  @Column({ type: 'integer', default: 0 }) sortOrder: number;
  @Column({ type: 'boolean', default: true }) isActive: boolean;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
