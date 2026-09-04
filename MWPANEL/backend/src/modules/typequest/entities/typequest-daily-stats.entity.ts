import { Entity, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, PrimaryColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { TypeQuestProfile } from './typequest-profile.entity';

@Entity('typequest_daily_stats')
export class TypeQuestDailyStats {
  @PrimaryColumn({ name: 'user_id' })
  userId: string;

  @PrimaryColumn({ type: 'date' })
  date: string; // YYYY-MM-DD format

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => TypeQuestProfile, profile => profile.dailyStats, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'profile_id', referencedColumnName: 'id' })
  profile: TypeQuestProfile;

  @Column({ name: 'profile_id', nullable: true })
  profileId: string;

  @Column({ name: 'time_played', type: 'int', default: 0 })
  timePlayed: number; // in minutes

  @Column({ name: 'sessions_count', type: 'int', default: 0 })
  sessionsCount: number;

  @Column({ name: 'best_wpm', type: 'decimal', precision: 5, scale: 2, default: 0.00 })
  bestWpm: number;

  @Column({ name: 'best_accuracy', type: 'decimal', precision: 5, scale: 2, default: 0.00 })
  bestAccuracy: number;

  @Column({ name: 'xp_earned', type: 'int', default: 0 })
  xpEarned: number;

  @Column({ name: 'coins_earned', type: 'int', default: 0 })
  coinsEarned: number;

  @Column({ name: 'games_completed', type: 'int', default: 0 })
  gamesCompleted: number;

  @Column({ name: 'lessons_completed', type: 'int', default: 0 })
  lessonsCompleted: number;

  @Column({ name: 'achievements_unlocked', type: 'int', default: 0 })
  achievementsUnlocked: number;

  @Column({ name: 'daily_challenge_completed', type: 'boolean', default: false })
  dailyChallengeCompleted: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  // Helper methods
  static getTodayKey(): string {
    // Use Spanish timezone (Europe/Madrid) for proper midnight reset
    const today = new Date();
    const madridTime = new Date(today.toLocaleString("en-US", {timeZone: "Europe/Madrid"}));
    return madridTime.toISOString().split('T')[0];
  }

  static getYesterdayKey(): string {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().split('T')[0];
  }

  static getWeekKeys(): string[] {
    const keys = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      keys.push(date.toISOString().split('T')[0]);
    }
    return keys;
  }

  addSession(wpm: number, accuracy: number, duration: number, xp: number, coins: number, gameType: string): void {
    this.sessionsCount++;
    this.timePlayed += Math.floor(duration / 60); // Convert seconds to minutes
    this.bestWpm = Math.max(this.bestWpm, wpm);
    this.bestAccuracy = Math.max(this.bestAccuracy, accuracy);
    this.xpEarned += xp;
    this.coinsEarned += coins;
    
    if (gameType === 'lesson') {
      this.lessonsCompleted++;
    } else {
      this.gamesCompleted++;
    }
  }

  canPlayMore(): boolean {
    return this.timePlayed < 20; // 20 minute daily limit
  }

  getRemainingTime(): number {
    return Math.max(0, (20 * 60) - (this.timePlayed * 60)); // Return in seconds
  }

  getTotalTime(): number {
    return this.timePlayed * 60; // Convert minutes to seconds
  }

  getProgressToday(): {
    timeProgress: number;
    xpProgress: number;
    gamesProgress: number;
  } {
    const timeProgress = Math.min((this.timePlayed / 20) * 100, 100);
    const xpProgress = Math.min((this.xpEarned / 50) * 100, 100); // Target 50 XP per day
    const gamesProgress = Math.min((this.gamesCompleted / 3) * 100, 100); // Target 3 games per day
    
    return {
      timeProgress,
      xpProgress,
      gamesProgress
    };
  }

  getPerformanceScore(): number {
    // Calculate a performance score based on various factors
    let score = 0;
    
    // Time played factor (up to 20 points)
    score += Math.min(this.timePlayed, 20);
    
    // WPM factor (up to 30 points)
    score += Math.min(this.bestWpm * 0.5, 30);
    
    // Accuracy factor (up to 25 points)
    score += (this.bestAccuracy / 100) * 25;
    
    // Consistency factor (up to 15 points)
    if (this.sessionsCount >= 3) score += 15;
    else if (this.sessionsCount >= 2) score += 10;
    else if (this.sessionsCount >= 1) score += 5;
    
    // Challenge completion factor (up to 10 points)
    if (this.dailyChallengeCompleted) score += 10;
    
    return Math.round(score);
  }

  getDateObject(): Date {
    return new Date(this.date + 'T00:00:00Z');
  }

  isToday(): boolean {
    return this.date === TypeQuestDailyStats.getTodayKey();
  }

  isYesterday(): boolean {
    return this.date === TypeQuestDailyStats.getYesterdayKey();
  }

  getDayOfWeek(): string {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[this.getDateObject().getDay()];
  }

  getWeekNumber(): number {
    const date = this.getDateObject();
    const firstDayOfYear = new Date(date.getFullYear(), 0, 1);
    const pastDaysOfYear = (date.getTime() - firstDayOfYear.getTime()) / 86400000;
    return Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
  }
}