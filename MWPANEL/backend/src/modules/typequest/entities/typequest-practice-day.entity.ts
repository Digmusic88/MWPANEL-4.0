import { Entity, PrimaryColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('typequest_practice_days')
export class TypeQuestPracticeDay {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @PrimaryColumn({ type: 'date' })
  date: string; // YYYY-MM-DD format

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ name: 'practiced', type: 'boolean', default: true })
  practiced: boolean; // Always true, just to be explicit

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  // Helper method to get today's key
  static getTodayKey(): string {
    const today = new Date();
    return today.toISOString().split('T')[0];
  }

  // Helper method to get yesterday's key
  static getYesterdayKey(): string {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().split('T')[0];
  }

  // Helper method to get date N days ago
  static getDateKey(daysAgo: number): string {
    const date = new Date();
    date.setDate(date.getDate() - daysAgo);
    return date.toISOString().split('T')[0];
  }
}