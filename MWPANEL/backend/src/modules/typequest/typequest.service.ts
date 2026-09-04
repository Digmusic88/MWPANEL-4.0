import { Injectable } from '@nestjs/common';
import { TypeQuestProfileService } from './services/typequest-profile.service';
import { TypeQuestSessionService } from './services/typequest-session.service';
import { TypeQuestStatsService } from './services/typequest-stats.service';
import { User } from '../users/entities/user.entity';

@Injectable()
export class TypeQuestService {
  constructor(
    private readonly profileService: TypeQuestProfileService,
    private readonly sessionService: TypeQuestSessionService,
    private readonly statsService: TypeQuestStatsService,
  ) {}

  async getDashboardWidget(user: User) {
    const profile = await this.profileService.findByUserId(user.id);
    
    if (!profile) {
      return {
        hasProfile: false,
        message: 'TypeQuest profile not created yet',
        initUrl: '/typequest'
      };
    }

    const timeData = await this.statsService.getRemainingTime(user.id);
    const todayStats = await this.statsService.getDailyStats(user.id);
    const recentSessions = await this.sessionService.getUserSessions(user.id, 3);

    return {
      hasProfile: true,
      profile: {
        level: profile.level,
        xp: profile.xp,
        coins: profile.coins,
        currentStreak: profile.currentStreak,
        ageGroup: profile.ageGroup
      },
      timeRemaining: timeData.remaining,
      canPlay: timeData.canPlay,
      todayStats: todayStats ? {
        timePlayed: todayStats.timePlayed,
        bestWpm: todayStats.bestWpm,
        bestAccuracy: todayStats.bestAccuracy,
        gamesCompleted: todayStats.gamesCompleted
      } : null,
      recentSessions: recentSessions.map(session => ({
        id: session.id,
        gameType: session.gameType,
        wpmAverage: session.wpmAverage,
        accuracy: session.accuracy,
        xpEarned: session.xpEarned,
        createdAt: session.createdAt
      })),
      quickActions: [
        {
          label: 'Quick Play',
          icon: 'gamepad',
          url: '/typequest/games',
          disabled: !timeData.canPlay
        },
        {
          label: 'Lessons',
          icon: 'book',
          url: '/typequest/lessons',
          disabled: !timeData.canPlay
        },
        {
          label: 'Achievements',
          icon: 'trophy',
          url: '/typequest/achievements',
          disabled: false
        }
      ]
    };
  }

  async getClassReport(classGroupId: string, timeframe: 'week' | 'month') {
    try {
      // This would need to be connected to the class groups and students modules
      // For now, return a structured response that can be implemented later
      const students = await this.getClassStudents(classGroupId);
      const studentReports = await Promise.all(
        students.map(async (studentId) => {
          const profile = await this.profileService.findByUserId(studentId);
          const progressStats = await this.statsService.getProgressStats(studentId, timeframe);
          return {
            studentId,
            profile,
            stats: progressStats
          };
        })
      );

      const activeStudents = studentReports.filter(s => s.profile);
      const totalStats = this.aggregateClassStats(studentReports);

      return {
        classGroupId,
        timeframe,
        students: studentReports,
        averageWpm: totalStats.averageWpm,
        averageAccuracy: totalStats.averageAccuracy,
        totalTimePlayed: totalStats.totalTimePlayed,
        activeStudents: activeStudents.length,
        strugglingStudents: this.identifyStrugglingStudents(studentReports),
        topPerformers: this.identifyTopPerformers(studentReports),
        generatedAt: new Date(),
        insights: this.generateClassInsights(totalStats, studentReports)
      };
    } catch (error) {
      console.error('Error generating class report:', error);
      return {
        classGroupId,
        timeframe,
        students: [],
        averageWpm: 0,
        averageAccuracy: 0,
        totalTimePlayed: 0,
        activeStudents: 0,
        strugglingStudents: [],
        topPerformers: [],
        generatedAt: new Date(),
        error: 'Failed to generate report'
      };
    }
  }

  async getStudentReport(studentId: string, timeframe: 'week' | 'month') {
    try {
      const profile = await this.profileService.findByUserId(studentId);
      const progressStats = await this.statsService.getProgressStats(studentId, timeframe);
      const weeklyStats = await this.statsService.getWeeklyStats(studentId);
      const streakData = await this.statsService.getStreakData(studentId);
      
      // Calculate improvement metrics
      const improvements = {
        wpmGrowth: progressStats.trends.wpmGrowth,
        accuracyGrowth: progressStats.trends.accuracyGrowth,
        consistencyScore: progressStats.trends.consistencyScore
      };

      // Determine if student is struggling
      const struggling = this.isStudentStruggling(profile, progressStats);

      return {
        userId: studentId,
        profile,
        weeklyStats,
        progressStats,
        streakData,
        improvements,
        struggling,
        recommendations: this.generateStudentRecommendations(profile, progressStats),
        generatedAt: new Date()
      };
    } catch (error) {
      console.error('Error generating student report:', error);
      return {
        userId: studentId,
        profile: null,
        weeklyStats: [],
        improvements: {
          wpmGrowth: 0,
          accuracyGrowth: 0,
          consistencyScore: 0
        },
        struggling: false,
        error: 'Failed to generate report'
      };
    }
  }

  async getFamilyReports(familyUserId: string, timeframe: 'week' | 'month') {
    try {
      // This would need to be connected to the families module to get children
      const childrenIds = await this.getFamilyChildren(familyUserId);
      
      const childrenReports = await Promise.all(
        childrenIds.map(async (childId) => {
          return await this.getStudentReport(childId, timeframe);
        })
      );

      return {
        familyUserId,
        timeframe,
        children: childrenReports,
        summary: this.generateFamilySummary(childrenReports),
        generatedAt: new Date()
      };
    } catch (error) {
      console.error('Error generating family reports:', error);
      return {
        familyUserId,
        timeframe,
        children: [],
        summary: null,
        error: 'Failed to generate reports'
      };
    }
  }

  async getUserSettings(userId: string) {
    // TODO: Implement user settings retrieval
    return {
      soundEnabled: true,
      musicEnabled: true,
      keyboardHints: true,
      difficulty: 'normal',
      fontSize: 'medium',
      theme: 'auto',
      language: 'auto'
    };
  }

  async updateUserSettings(userId: string, settings: any) {
    // TODO: Implement user settings update
    return settings;
  }

  // Helper methods for report generation
  private async getClassStudents(classGroupId: string): Promise<string[]> {
    // TODO: Connect to class groups module to get actual student IDs
    // For now, return empty array - this would be implemented when connecting to the class groups module
    return [];
  }

  private async getFamilyChildren(familyUserId: string): Promise<string[]> {
    // TODO: Connect to families module to get children IDs
    // For now, return empty array - this would be implemented when connecting to the families module
    return [];
  }

  private aggregateClassStats(studentReports: any[]) {
    const validReports = studentReports.filter(r => r.profile && r.stats);
    
    if (validReports.length === 0) {
      return {
        averageWpm: 0,
        averageAccuracy: 0,
        totalTimePlayed: 0
      };
    }

    const totalWpm = validReports.reduce((sum, r) => sum + (r.profile.wpmAverage || 0), 0);
    const totalAccuracy = validReports.reduce((sum, r) => sum + (r.profile.accuracyAverage || 0), 0);
    const totalTime = validReports.reduce((sum, r) => sum + (r.profile.totalTimePlayed || 0), 0);

    return {
      averageWpm: Math.round((totalWpm / validReports.length) * 10) / 10,
      averageAccuracy: Math.round((totalAccuracy / validReports.length) * 10) / 10,
      totalTimePlayed: totalTime
    };
  }

  private identifyStrugglingStudents(studentReports: any[]): any[] {
    return studentReports
      .filter(r => r.profile && (
        r.profile.wpmAverage < 10 || 
        r.profile.accuracyAverage < 70 ||
        (r.stats && r.stats.trends.consistencyScore < 30)
      ))
      .slice(0, 5); // Return top 5 struggling students
  }

  private identifyTopPerformers(studentReports: any[]): any[] {
    return studentReports
      .filter(r => r.profile)
      .sort((a, b) => {
        const scoreA = (a.profile.wpmAverage || 0) * 0.6 + (a.profile.accuracyAverage || 0) * 0.4;
        const scoreB = (b.profile.wpmAverage || 0) * 0.6 + (b.profile.accuracyAverage || 0) * 0.4;
        return scoreB - scoreA;
      })
      .slice(0, 5); // Return top 5 performers
  }

  private generateClassInsights(totalStats: any, studentReports: any[]): string[] {
    const insights = [];
    const validReports = studentReports.filter(r => r.profile);

    if (validReports.length === 0) {
      insights.push('No active TypeQuest users in this class yet.');
      return insights;
    }

    if (totalStats.averageWpm > 25) {
      insights.push(`Excellent class performance! Average typing speed is ${totalStats.averageWpm} WPM.`);
    } else if (totalStats.averageWpm < 15) {
      insights.push(`Class needs more practice. Average typing speed is ${totalStats.averageWpm} WPM.`);
    }

    if (totalStats.averageAccuracy > 90) {
      insights.push(`Great accuracy! Class average is ${totalStats.averageAccuracy}%.`);
    }

    const strugglingCount = this.identifyStrugglingStudents(studentReports).length;
    if (strugglingCount > validReports.length * 0.3) {
      insights.push(`${strugglingCount} students may need additional support.`);
    }

    const activePercentage = (validReports.length / studentReports.length) * 100;
    if (activePercentage < 50) {
      insights.push(`Only ${activePercentage.toFixed(0)}% of students are actively using TypeQuest.`);
    }

    return insights;
  }

  private isStudentStruggling(profile: any, progressStats: any): boolean {
    if (!profile) return true;

    return (
      profile.wpmAverage < 10 ||
      profile.accuracyAverage < 70 ||
      (progressStats && progressStats.trends.consistencyScore < 30) ||
      (progressStats && progressStats.trends.wpmGrowth < -5)
    );
  }

  private generateStudentRecommendations(profile: any, progressStats: any): string[] {
    const recommendations = [];

    if (!profile) {
      recommendations.push('Student should create a TypeQuest profile and start practicing.');
      return recommendations;
    }

    if (profile.wpmAverage < 15) {
      recommendations.push('Focus on building muscle memory with home row exercises.');
    }

    if (profile.accuracyAverage < 80) {
      recommendations.push('Slow down and focus on accuracy before increasing speed.');
    }

    if (progressStats && progressStats.trends.consistencyScore < 50) {
      recommendations.push('Practice more regularly - daily sessions show better results.');
    }

    if (profile.level < 3) {
      recommendations.push('Complete more lessons to unlock advanced games and features.');
    }

    if (profile.currentStreak === 0) {
      recommendations.push('Start a practice streak to build consistent typing habits.');
    }

    return recommendations;
  }

  private generateFamilySummary(childrenReports: any[]): any {
    const activeChildren = childrenReports.filter(r => r.profile);
    
    if (activeChildren.length === 0) {
      return {
        totalChildren: childrenReports.length,
        activeChildren: 0,
        averageProgress: 0,
        totalPracticeTime: 0,
        recommendations: ['Encourage children to start using TypeQuest for typing practice.']
      };
    }

    const totalWpm = activeChildren.reduce((sum, r) => sum + (r.profile.wpmAverage || 0), 0);
    const totalTime = activeChildren.reduce((sum, r) => sum + (r.profile.totalTimePlayed || 0), 0);
    const averageProgress = activeChildren.reduce((sum, r) => sum + (r.profile.level || 1), 0) / activeChildren.length;

    return {
      totalChildren: childrenReports.length,
      activeChildren: activeChildren.length,
      averageWpm: Math.round((totalWpm / activeChildren.length) * 10) / 10,
      averageProgress: Math.round(averageProgress * 10) / 10,
      totalPracticeTime: totalTime,
      topPerformer: activeChildren.sort((a, b) => 
        (b.profile.wpmAverage || 0) - (a.profile.wpmAverage || 0)
      )[0],
      recommendations: this.generateFamilyRecommendations(childrenReports)
    };
  }

  private generateFamilyRecommendations(childrenReports: any[]): string[] {
    const recommendations = [];
    const strugglingChildren = childrenReports.filter(r => r.struggling);

    if (strugglingChildren.length > 0) {
      recommendations.push(`${strugglingChildren.length} child(ren) may need extra encouragement with typing practice.`);
    }

    const inactiveChildren = childrenReports.filter(r => !r.profile);
    if (inactiveChildren.length > 0) {
      recommendations.push(`${inactiveChildren.length} child(ren) haven't started using TypeQuest yet.`);
    }

    if (childrenReports.some(r => r.profile && r.profile.wpmAverage > 30)) {
      recommendations.push('Some children are showing excellent progress! Consider setting family typing challenges.');
    }

    return recommendations;
  }

  // NEW METHOD: Get students with TypeQuest profiles for leaderboards
  async getStudentsForLeaderboards(classId?: string) {
    try {
      // Get all students with TypeQuest profiles
      const studentsWithProfiles = await this.profileService.getStudentsWithProfiles(classId);
      
      // Transform to leaderboard format
      const leaderboardData = studentsWithProfiles.map(student => ({
        id: student.user.id,
        username: student.user.username,
        firstName: student.user.firstName,
        lastName: student.user.lastName,
        displayName: `${student.user.firstName} ${student.user.lastName}`,
        classId: student.classId,
        className: student.className,
        level: student.profile.level || 1,
        averageWPM: student.profile.wpmAverage || 0,
        bestWPM: student.profile.wpmBest || 0,
        averageAccuracy: student.profile.accuracyAverage || 0,
        bestAccuracy: student.profile.accuracyBest || 0,
        totalPlayTime: student.profile.totalTimePlayed || 0,
        totalSessions: student.profile.totalSessions || 0,
        xp: student.profile.xp || 0,
        coins: student.profile.coins || 0,
        currentStreak: student.profile.currentStreak || 0,
        lastActiveDate: student.profile.lastActiveDate || new Date(),
        ageGroup: student.profile.ageGroup || 'explorer'
      }));

      return leaderboardData;
    } catch (error) {
      console.error('❌ Error getting students for leaderboards:', error);
      throw error;
    }
  }
}
