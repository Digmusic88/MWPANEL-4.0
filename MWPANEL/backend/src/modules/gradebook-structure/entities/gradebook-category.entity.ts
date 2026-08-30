import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { GradebookTab } from './gradebook-tab.entity';

export type GradebookCalculationMode = 'average' | 'average_ignore_empty' | 'weighted' | 'sum' | null;

@Entity('gradebook_categories')
export class GradebookCategory {
  @PrimaryGeneratedColumn('uuid') id: string;

  @Column('uuid') tabId: string;
  @ManyToOne(() => GradebookTab, (tab) => tab.categories, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tabId' })
  tab: GradebookTab;

  @Column({ type: 'varchar', length: 255 }) name: string;
  @Column({ type: 'varchar', length: 20, nullable: true }) calculationMode: GradebookCalculationMode;
  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true }) weight: string | null;
  @Column({ type: 'int', default: 0 }) sortOrder: number;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
