import {
  Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn,
  CreateDateColumn, UpdateDateColumn, Unique, Index,
} from 'typeorm';
import { RubricCriterion } from '../../activities/entities/rubric-criterion.entity';
import { BasicKnowledge } from '../../competencies/entities/basic-knowledge.entity';

export enum RubricCriterionKnowledgeStatus {
  SUGGESTED = 'suggested',
  CONFIRMED = 'confirmed',
  REJECTED = 'rejected',
}

export enum RubricCriterionKnowledgeSource {
  AI = 'ai',
  MANUAL = 'manual',
}

@Entity('rubric_criterion_basic_knowledge')
@Unique('UQ_rcbk_criterion_saber', ['rubricCriterionId', 'basicKnowledgeId'])
@Index('IDX_rcbk_criterion', ['rubricCriterionId'])
export class RubricCriterionBasicKnowledge {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  rubricCriterionId: string;

  @ManyToOne(() => RubricCriterion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rubricCriterionId' })
  rubricCriterion: RubricCriterion;

  @Column('uuid')
  basicKnowledgeId: string;

  @ManyToOne(() => BasicKnowledge, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'basicKnowledgeId' })
  basicKnowledge: BasicKnowledge;

  @Column({ type: 'varchar', length: 16, default: RubricCriterionKnowledgeStatus.SUGGESTED })
  status: RubricCriterionKnowledgeStatus;

  @Column({ type: 'varchar', length: 16, default: RubricCriterionKnowledgeSource.AI })
  source: RubricCriterionKnowledgeSource;

  @Column({ type: 'decimal', precision: 4, scale: 3, nullable: true })
  confidence: number | null;

  @Column('uuid', { nullable: true })
  createdBy: string | null;

  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}
