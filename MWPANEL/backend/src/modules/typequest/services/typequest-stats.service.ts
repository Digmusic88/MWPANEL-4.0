import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { TypeQuestDailyStats } from '../entities/typequest-daily-stats.entity';
import { User } from '../../users/entities/user.entity';

@Injectable()
export class TypeQuestStatsService {
  constructor(
    @InjectRepository(TypeQuestDailyStats)
    private readonly dailyStatsRepository: Repository<TypeQuestDailyStats>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async canUserPlay(userId: string): Promise<boolean> {
    // Check user role - only students have time limits
    const user = await this.userRepository.findOne({ where: { id: userId } });
    const isStudent = user?.role === 'student';
    
    // Non-students can always play
    if (!isStudent) {
      return true;
    }
    
    // Students are subject to daily limits
    const todayStats = await this.getDailyStats(userId);
    return !todayStats || todayStats.canPlayMore();
  }

  async getRemainingTime(userId: string): Promise<{ 
    remaining: number; 
    canPlay: boolean; 
    usedToday: number; 
    totalLimit: number;
    shouldLogout: boolean;
    nextResetTime: string;
  }> {
    // Check user role - only students have time limits
    const user = await this.userRepository.findOne({ where: { id: userId } });
    const isStudent = user?.role === 'student';
    const todayStats = await this.getDailyStats(userId);
    const totalLimit = isStudent ? 1200 : 999999; // 20 minutes for students, unlimited for others (999999 = ~277 hours)
    
    // Calculate next reset time (00:00 next day)
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    const nextResetTime = tomorrow.toISOString();

    if (!todayStats) {
      return { 
        remaining: totalLimit, 
        canPlay: true, 
        usedToday: 0, 
        totalLimit,
        shouldLogout: false,
        nextResetTime
      };
    }

    const usedToday = todayStats.timePlayed * 60; // Convert minutes to seconds
    
    // For non-students (unlimited time), always allow play
    const remaining = isStudent ? Math.max(0, totalLimit - usedToday) : 999999;
    const canPlay = isStudent ? remaining > 0 : true;
    const shouldLogout = isStudent ? !canPlay : false;
    
    return {
      remaining,
      canPlay,
      usedToday,
      totalLimit,
      shouldLogout,
      nextResetTime
    };
  }

  async getDailyStats(userId: string, date?: string): Promise<TypeQuestDailyStats | null> {
    const targetDate = date || TypeQuestDailyStats.getTodayKey();
    
    return this.dailyStatsRepository.findOne({
      where: { userId, date: targetDate }
    });
  }

  async getWeeklyStats(userId: string, weekStart?: string): Promise<TypeQuestDailyStats[]> {
    const weekKeys = weekStart 
      ? this.getWeekKeysFromStart(weekStart)
      : TypeQuestDailyStats.getWeekKeys();

    const stats = await this.dailyStatsRepository.find({
      where: { userId },
      order: { date: 'ASC' }
    });

    // Fill in missing days with zero stats
    return weekKeys.map(date => {
      const existingStat = stats.find(stat => stat.date === date);
      if (existingStat) {
        return existingStat;
      }

      // Return a placeholder with zero values
      return {
        userId,
        date,
        timePlayed: 0,
        sessionsCount: 0,
        bestWpm: 0,
        bestAccuracy: 0,
        xpEarned: 0,
        coinsEarned: 0,
        gamesCompleted: 0,
        lessonsCompleted: 0,
        achievementsUnlocked: 0,
        dailyChallengeCompleted: false,
        createdAt: new Date(),
        updatedAt: new Date()
      } as TypeQuestDailyStats;
    });
  }

  async updateDailyStats(userId: string, sessionData: {
    timePlayed: number;
    wpm: number;
    accuracy: number;
    xpEarned: number;
    coinsEarned: number;
    gameType: string;
  }): Promise<TypeQuestDailyStats> {
    const today = TypeQuestDailyStats.getTodayKey();
    
    let dailyStats = await this.getDailyStats(userId, today);

    if (!dailyStats) {
      // Create new daily stats
      dailyStats = this.dailyStatsRepository.create({
        userId,
        date: today,
        timePlayed: 0,
        sessionsCount: 0,
        bestWpm: 0,
        bestAccuracy: 0,
        xpEarned: 0,
        coinsEarned: 0,
        gamesCompleted: 0,
        lessonsCompleted: 0,
        achievementsUnlocked: 0,
        dailyChallengeCompleted: false
      });
    }

    // Update stats
    dailyStats.addSession(
      sessionData.wpm,
      sessionData.accuracy,
      sessionData.timePlayed * 60, // sessionData.timePlayed is in minutes, addSession expects seconds
      sessionData.xpEarned,
      sessionData.coinsEarned,
      sessionData.gameType
    );

    return this.dailyStatsRepository.save(dailyStats);
  }

  async getProgressStats(userId: string, timeframe: 'week' | 'month' | 'year') {
    const endDate = new Date();
    const startDate = new Date();

    switch (timeframe) {
      case 'week':
        startDate.setDate(endDate.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(endDate.getMonth() - 1);
        break;
      case 'year':
        startDate.setFullYear(endDate.getFullYear() - 1);
        break;
    }

    const stats = await this.dailyStatsRepository
      .createQueryBuilder('stats')
      .where('stats.userId = :userId', { userId })
      .andWhere('stats.date >= :startDate', { startDate: startDate.toISOString().split('T')[0] })
      .andWhere('stats.date <= :endDate', { endDate: endDate.toISOString().split('T')[0] })
      .orderBy('stats.date', 'ASC')
      .getMany();

    const totalStats = {
      totalTimePlayed: stats.reduce((sum, s) => sum + s.timePlayed, 0),
      totalSessions: stats.reduce((sum, s) => sum + s.sessionsCount, 0),
      totalXP: stats.reduce((sum, s) => sum + s.xpEarned, 0),
      totalCoins: stats.reduce((sum, s) => sum + s.coinsEarned, 0),
      totalGames: stats.reduce((sum, s) => sum + s.gamesCompleted, 0),
      totalLessons: stats.reduce((sum, s) => sum + s.lessonsCompleted, 0),
      totalAchievements: stats.reduce((sum, s) => sum + s.achievementsUnlocked, 0),
      challengesCompleted: stats.filter(s => s.dailyChallengeCompleted).length,
      averageWPM: stats.length > 0 
        ? stats.reduce((sum, s) => sum + s.bestWpm, 0) / stats.length 
        : 0,
      averageAccuracy: stats.length > 0 
        ? stats.reduce((sum, s) => sum + s.bestAccuracy, 0) / stats.length 
        : 0,
      bestWPM: stats.length > 0 
        ? Math.max(...stats.map(s => s.bestWpm)) 
        : 0,
      bestAccuracy: stats.length > 0 
        ? Math.max(...stats.map(s => s.bestAccuracy)) 
        : 0,
      consistentDays: stats.filter(s => s.timePlayed > 0).length,
      averageSessionTime: stats.length > 0 && stats.reduce((sum, s) => sum + s.sessionsCount, 0) > 0
        ? stats.reduce((sum, s) => sum + s.timePlayed, 0) / stats.reduce((sum, s) => sum + s.sessionsCount, 0)
        : 0
    };

    // Calculate growth trends
    const midPoint = Math.floor(stats.length / 2);
    const firstHalf = stats.slice(0, midPoint);
    const secondHalf = stats.slice(midPoint);

    const firstHalfAvgWPM = firstHalf.length > 0 
      ? firstHalf.reduce((sum, s) => sum + s.bestWpm, 0) / firstHalf.length 
      : 0;
    const secondHalfAvgWPM = secondHalf.length > 0 
      ? secondHalf.reduce((sum, s) => sum + s.bestWpm, 0) / secondHalf.length 
      : 0;

    const firstHalfAvgAccuracy = firstHalf.length > 0 
      ? firstHalf.reduce((sum, s) => sum + s.bestAccuracy, 0) / firstHalf.length 
      : 0;
    const secondHalfAvgAccuracy = secondHalf.length > 0 
      ? secondHalf.reduce((sum, s) => sum + s.bestAccuracy, 0) / secondHalf.length 
      : 0;

    const trends = {
      wpmGrowth: secondHalfAvgWPM - firstHalfAvgWPM,
      accuracyGrowth: secondHalfAvgAccuracy - firstHalfAvgAccuracy,
      consistencyScore: (totalStats.consistentDays / stats.length) * 100
    };

    return {
      timeframe,
      period: {
        start: startDate.toISOString().split('T')[0],
        end: endDate.toISOString().split('T')[0],
        days: stats.length
      },
      totals: totalStats,
      trends,
      dailyData: stats,
      insights: this.generateInsights(totalStats, trends)
    };
  }

  async markDailyChallengeCompleted(userId: string, date?: string): Promise<TypeQuestDailyStats> {
    const targetDate = date || TypeQuestDailyStats.getTodayKey();
    
    let dailyStats = await this.getDailyStats(userId, targetDate);
    
    if (!dailyStats) {
      dailyStats = this.dailyStatsRepository.create({
        userId,
        date: targetDate,
        timePlayed: 0,
        sessionsCount: 0,
        bestWpm: 0,
        bestAccuracy: 0,
        xpEarned: 0,
        coinsEarned: 0,
        gamesCompleted: 0,
        lessonsCompleted: 0,
        achievementsUnlocked: 0,
        dailyChallengeCompleted: false
      });
    }

    dailyStats.dailyChallengeCompleted = true;
    return this.dailyStatsRepository.save(dailyStats);
  }

  async getStreakData(userId: string): Promise<{
    currentStreak: number;
    longestStreak: number;
    streakDates: string[];
  }> {
    // Get last 30 days of stats
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(endDate.getDate() - 30);

    const stats = await this.dailyStatsRepository
      .createQueryBuilder('stats')
      .where('stats.userId = :userId', { userId })
      .andWhere('stats.date >= :startDate', { startDate: startDate.toISOString().split('T')[0] })
      .andWhere('stats.timePlayed > 0')
      .orderBy('stats.date', 'DESC')
      .getMany();

    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;
    const streakDates: string[] = [];

    // Calculate current streak (from today backwards)
    const today = TypeQuestDailyStats.getTodayKey();
    let checkDate = new Date();
    
    for (let i = 0; i < 30; i++) {
      const dateKey = checkDate.toISOString().split('T')[0];
      const hasStat = stats.some(stat => stat.date === dateKey);
      
      if (hasStat) {
        if (dateKey <= today) {
          currentStreak++;
          streakDates.unshift(dateKey);
        }
        tempStreak++;
        longestStreak = Math.max(longestStreak, tempStreak);
      } else {
        if (dateKey <= today && currentStreak === i) {
          // Current streak is broken
          break;
        }
        tempStreak = 0;
      }
      
      checkDate.setDate(checkDate.getDate() - 1);
    }

    return {
      currentStreak,
      longestStreak,
      streakDates
    };
  }

  // Helper methods
  private getWeekKeysFromStart(weekStart: string): string[] {
    const keys = [];
    const startDate = new Date(weekStart);
    
    for (let i = 0; i < 7; i++) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + i);
      keys.push(date.toISOString().split('T')[0]);
    }
    
    return keys;
  }

  private generateInsights(totals: any, trends: any): string[] {
    const insights = [];

    if (trends.wpmGrowth > 5) {
      insights.push(`Great progress! Your typing speed improved by ${trends.wpmGrowth.toFixed(1)} WPM.`);
    } else if (trends.wpmGrowth < -2) {
      insights.push(`Your typing speed decreased by ${Math.abs(trends.wmpGrowth).toFixed(1)} WPM. Practice more to improve!`);
    }

    if (trends.accuracyGrowth > 2) {
      insights.push(`Excellent! Your accuracy improved by ${trends.accuracyGrowth.toFixed(1)}%.`);
    }

    if (trends.consistencyScore > 80) {
      insights.push(`You're very consistent! You practiced on ${trends.consistencyScore.toFixed(0)}% of days.`);
    } else if (trends.consistencyScore < 30) {
      insights.push(`Try to practice more regularly. Consistency is key to improvement!`);
    }

    if (totals.bestWPM > 50) {
      insights.push(`Outstanding! You reached ${totals.bestWPM} WPM - that's professional level!`);
    } else if (totals.bestWPM > 30) {
      insights.push(`Good progress! You reached ${totals.bestWPM} WPM. Keep it up!`);
    }

    if (totals.bestAccuracy > 95) {
      insights.push(`Perfect precision! You achieved ${totals.bestAccuracy.toFixed(1)}% accuracy.`);
    }

    return insights;
  }
}
