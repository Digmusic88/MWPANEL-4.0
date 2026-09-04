import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

export type ChallengeType = 'speed' | 'accuracy' | 'endurance' | 'combo' | 'themed';
export type ChallengeDifficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type ChallengeStatus = 'available' | 'completed' | 'expired' | 'locked';

@Entity('typequest_daily_challenges')
@Index(['userId', 'date'], { unique: true })
@Index(['date', 'ageGroup'])
@Index(['challengeType', 'difficulty'])
export class TypeQuestDailyChallenge {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'date' })
  @Index()
  date: string; // YYYY-MM-DD format

  @Column({
    type: 'enum',
    enum: ['speed', 'accuracy', 'endurance', 'combo', 'themed'],
    default: 'speed'
  })
  challengeType: ChallengeType;

  @Column({
    type: 'enum',
    enum: ['easy', 'medium', 'hard', 'expert'],
    default: 'medium'
  })
  difficulty: ChallengeDifficulty;

  @Column({
    type: 'enum',
    enum: ['starter', 'explorer', 'master'],
  })
  ageGroup: 'starter' | 'explorer' | 'master';

  @Column({ type: 'varchar', length: 100 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'jsonb' })
  challengeConfig: {
    // Speed Challenge
    targetWPM?: number;
    minDuration?: number; // seconds
    
    // Accuracy Challenge  
    targetAccuracy?: number;
    maxErrors?: number;
    
    // Endurance Challenge
    minTimeToPlay?: number; // minutes
    sessionsRequired?: number;
    
    // Combo Challenge
    wpmTarget?: number;
    accuracyTarget?: number;
    
    // Themed Challenge
    theme?: string;
    requiredWords?: string[];
    gameType?: string;
    
    // Common config
    xpReward?: number;
    coinsReward?: number;
    badgeReward?: string;
    streakMultiplier?: number;
  };

  @Column({ type: 'jsonb', nullable: true })
  progress: {
    currentProgress: number;
    maxProgress: number;
    sessionsCompleted: number;
    bestWPM?: number;
    bestAccuracy?: number;
    timeSpent?: number; // seconds
    completed: boolean;
    completedAt?: Date;
  } | null;

  @Column({
    type: 'enum',
    enum: ['available', 'completed', 'expired', 'locked'],
    default: 'available'
  })
  status: ChallengeStatus;

  @Column({ type: 'int', default: 0 })
  xpEarned: number;

  @Column({ type: 'int', default: 0 })
  coinsEarned: number;

  @Column({ type: 'varchar', length: 50, nullable: true })
  badgeEarned: string | null;

  @Column({ type: 'int', default: 1 })
  streakDays: number;

  @Column({ type: 'boolean', default: false })
  isStreakBonus: boolean;

  @Column({ type: 'timestamp', nullable: true })
  completedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  expiresAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  // Virtual properties
  get isCompleted(): boolean {
    return this.status === 'completed';
  }

  get isExpired(): boolean {
    return this.expiresAt && new Date() > this.expiresAt;
  }

  get progressPercentage(): number {
    if (!this.progress || this.progress.maxProgress === 0) return 0;
    return Math.min(100, (this.progress.currentProgress / this.progress.maxProgress) * 100);
  }

  get remainingTime(): number {
    if (!this.expiresAt) return 0;
    const now = new Date().getTime();
    const expires = new Date(this.expiresAt).getTime();
    return Math.max(0, expires - now);
  }
}