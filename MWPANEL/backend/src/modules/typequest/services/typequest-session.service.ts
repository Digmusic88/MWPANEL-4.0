import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan } from 'typeorm';
import { TypeQuestSession, GameType, Language } from '../entities/typequest-session.entity';
import { TypeQuestProfileService } from './typequest-profile.service';
import { TypeQuestStatsService } from './typequest-stats.service';
import { StartSessionDto, UpdateSessionDto, EndSessionDto } from '../dto/session.dto';

@Injectable()
export class TypeQuestSessionService {
  constructor(
    @InjectRepository(TypeQuestSession)
    private readonly sessionRepository: Repository<TypeQuestSession>,
    private readonly profileService: TypeQuestProfileService,
    private readonly statsService: TypeQuestStatsService,
  ) {}

  async startSession(userId: string, startSessionDto: StartSessionDto): Promise<TypeQuestSession> {
    // Check if user has an active session
    const activeSession = await this.getActiveSession(userId);
    if (activeSession) {
      throw new ForbiddenException('Ya tienes una sesión activa. Termina la actual antes de empezar una nueva.');
    }

    // Check daily time limit
    const canPlay = await this.statsService.canUserPlay(userId);
    if (!canPlay) {
      throw new ForbiddenException('Límite de tiempo diario alcanzado. Vuelve mañana para continuar jugando.');
    }

    // Validate game type for user's age group
    const profile = await this.profileService.findByUserId(userId);
    if (profile && !this.isGameAgeAppropriate(startSessionDto.gameType, profile.ageGroup)) {
      throw new ForbiddenException('Este juego no es apropiado para tu grupo de edad.');
    }

    const session = this.sessionRepository.create({
      userId,
      gameType: startSessionDto.gameType,
      language: startSessionDto.language,
      lessonId: startSessionDto.lessonId,
      sessionData: startSessionDto.sessionData,
      startTime: new Date(),
      duration: 0,
      wpmAverage: 0,
      accuracy: 100,
      errorsCount: 0,
      charactersTyped: 0,
      wordsCompleted: 0,
      xpEarned: 0,
      coinsEarned: 0,
      completed: false,
    });

    return this.sessionRepository.save(session);
  }

  async updateSession(
    sessionId: string, 
    userId: string, 
    updateSessionDto: UpdateSessionDto
  ): Promise<TypeQuestSession> {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, userId }
    });

    if (!session) {
      throw new NotFoundException('Sesión no encontrada.');
    }

    if (session.completed) {
      throw new ForbiddenException('No se puede actualizar una sesión que ya está completada.');
    }

    // Update session data
    Object.keys(updateSessionDto).forEach(key => {
      if (updateSessionDto[key] !== undefined) {
        session[key] = updateSessionDto[key];
      }
    });

    return this.sessionRepository.save(session);
  }

  async endSession(
    sessionId: string, 
    userId: string, 
    endSessionDto: EndSessionDto
  ): Promise<{
    session: TypeQuestSession;
    xpEarned: number;
    coinsEarned: number;
    levelUp: boolean;
    newAchievements: any[];
  }> {
    const session = await this.sessionRepository.findOne({
      where: { id: sessionId, userId }
    });

    if (!session) {
      throw new NotFoundException('Sesión no encontrada.');
    }

    if (session.completed) {
      throw new ForbiddenException('Esta sesión ya está completada.');
    }

    // Update session with final stats
    session.endTime = new Date();
    session.duration = endSessionDto.duration;
    session.wpmAverage = endSessionDto.wpmAverage;
    session.accuracy = endSessionDto.accuracy;
    session.errorsCount = endSessionDto.errorsCount;
    session.charactersTyped = endSessionDto.charactersTyped;
    session.wordsCompleted = endSessionDto.wordsCompleted;
    session.completed = endSessionDto.completed ?? true;
    session.sessionData = { ...session.sessionData, ...endSessionDto.sessionData };

    // Calculate rewards
    session.xpEarned = this.calculateXPEarned(session);
    session.coinsEarned = this.calculateCoinsEarned(session);

    const savedSession = await this.sessionRepository.save(session);

    // Update user profile
    const profileBefore = await this.profileService.findByUserId(userId);
    const levelBefore = profileBefore?.level || 1;

    // Add XP and coins to profile
    await this.profileService.addXP(userId, session.xpEarned);
    await this.profileService.addCoins(userId, session.coinsEarned);
    
    // Update averages (including best stats)
    await this.profileService.updateAverages(userId, session.wpmAverage, session.accuracy);
    
    // Add stars if earned (from session data)
    const starsEarned = session.sessionData?.starsEarned || 0;
    if (starsEarned > 0) {
      await this.profileService.addStars(userId, starsEarned);
    }
    
    // Update play time
    const minutesPlayed = Math.floor(session.duration / 60);
    await this.profileService.updatePlayTime(userId, minutesPlayed);
    
    // Check if this is the first session of the day BEFORE updating daily stats
    const todayStats = await this.statsService.getDailyStats(userId);
    const isFirstSessionToday = !todayStats || todayStats.sessionsCount === 0;
    
    // Update daily stats first
    await this.statsService.updateDailyStats(userId, {
      timePlayed: minutesPlayed,
      wpm: session.wpmAverage,
      accuracy: session.accuracy,
      xpEarned: session.xpEarned,
      coinsEarned: session.coinsEarned,
      gameType: session.gameType
    });
    
    // Only update streak if this is the first session of the day
    if (isFirstSessionToday) {
      await this.profileService.updateStreak(userId);
    }

    const profileAfter = await this.profileService.findByUserId(userId);
    const levelUp = (profileAfter?.level || 1) > levelBefore;

    // TODO: Check for new achievements
    const newAchievements = [];

    return {
      session: savedSession,
      xpEarned: session.xpEarned,
      coinsEarned: session.coinsEarned,
      levelUp,
      newAchievements
    };
  }

  async getActiveSession(userId: string): Promise<TypeQuestSession | null> {
    return this.sessionRepository.findOne({
      where: { 
        userId, 
        completed: false,
        endTime: null
      }
    });
  }

  async getUserSessions(
    userId: string, 
    limit: number = 10, 
    offset: number = 0
  ): Promise<TypeQuestSession[]> {
    return this.sessionRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset
    });
  }

  async getSessionsByGameType(
    userId: string, 
    gameType: GameType, 
    limit: number = 10
  ): Promise<TypeQuestSession[]> {
    return this.sessionRepository.find({
      where: { userId, gameType },
      order: { createdAt: 'DESC' },
      take: limit
    });
  }

  async getSessionsToday(userId: string): Promise<TypeQuestSession[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    return this.sessionRepository.find({
      where: { 
        userId,
        startTime: MoreThan(today)
      },
      order: { startTime: 'ASC' }
    });
  }

  async getSessionStats(userId: string, timeframe: 'day' | 'week' | 'month' = 'week') {
    const endDate = new Date();
    const startDate = new Date();
    
    switch (timeframe) {
      case 'day':
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'week':
        startDate.setDate(endDate.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(endDate.getMonth() - 1);
        break;
    }

    const sessions = await this.sessionRepository
      .createQueryBuilder('session')
      .where('session.userId = :userId', { userId })
      .andWhere('session.startTime >= :startDate', { startDate })
      .andWhere('session.startTime <= :endDate', { endDate })
      .andWhere('session.completed = :completed', { completed: true })
      .getMany();

    return {
      totalSessions: sessions.length,
      totalTime: sessions.reduce((sum, s) => sum + s.duration, 0),
      totalXP: sessions.reduce((sum, s) => sum + s.xpEarned, 0),
      totalCoins: sessions.reduce((sum, s) => sum + s.coinsEarned, 0),
      averageWPM: sessions.length > 0 
        ? sessions.reduce((sum, s) => sum + s.wpmAverage, 0) / sessions.length 
        : 0,
      averageAccuracy: sessions.length > 0 
        ? sessions.reduce((sum, s) => sum + s.accuracy, 0) / sessions.length 
        : 0,
      bestWPM: sessions.length > 0 
        ? Math.max(...sessions.map(s => s.wpmAverage)) 
        : 0,
      bestAccuracy: sessions.length > 0 
        ? Math.max(...sessions.map(s => s.accuracy)) 
        : 0,
      gameTypesPlayed: [...new Set(sessions.map(s => s.gameType))],
      sessionsData: sessions
    };
  }

  async deleteSession(sessionId: string, userId: string): Promise<void> {
    const result = await this.sessionRepository.delete({ id: sessionId, userId });
    if (result.affected === 0) {
      throw new NotFoundException('Sesión no encontrada.');
    }
  }

  // Helper methods
  private calculateXPEarned(session: TypeQuestSession): number {
    let baseXP = 0;

    // Base XP for time played (1 XP per minute)
    baseXP += Math.floor(session.duration / 60);

    // Accuracy bonus
    if (session.accuracy >= 95) baseXP += 10;
    else if (session.accuracy >= 90) baseXP += 5;
    else if (session.accuracy >= 80) baseXP += 2;

    // Speed bonus
    if (session.wpmAverage >= 60) baseXP += 15;
    else if (session.wpmAverage >= 40) baseXP += 10;
    else if (session.wpmAverage >= 25) baseXP += 5;

    // Completion bonus
    if (session.completed) baseXP += 5;

    // Game type multiplier
    const gameMultiplier = this.getGameXPMultiplier(session.gameType);
    baseXP = Math.floor(baseXP * gameMultiplier);

    return Math.max(1, baseXP); // Minimum 1 XP
  }

  private calculateCoinsEarned(session: TypeQuestSession): number {
    let coins = 0;

    // Base coins for time played (1 coin per 2 minutes)
    coins += Math.floor(session.duration / 120);

    // Accuracy bonus
    if (session.accuracy >= 95) coins += 5;
    else if (session.accuracy >= 90) coins += 3;
    else if (session.accuracy >= 80) coins += 1;

    // Speed bonus
    if (session.wpmAverage >= 50) coins += 5;
    else if (session.wpmAverage >= 30) coins += 3;
    else if (session.wpmAverage >= 20) coins += 1;

    // Completion bonus
    if (session.completed) coins += 2;

    return Math.max(0, coins);
  }

  private getGameXPMultiplier(gameType: GameType): number {
    const multipliers = {
      'lesson': 1.2,
      'bubble_letters': 1.0,
      'animal_parade': 1.0,
      'paint_rainbow': 1.0,
      'word_warriors': 1.1,
      'space_typer': 1.1,
      'mystery_island': 1.1,
      'code_breaker': 1.3,
      'social_simulator': 1.2,
      'battle_royale': 1.4,
      'free_typing': 0.8
    };

    return multipliers[gameType] || 1.0;
  }

  private isGameAgeAppropriate(gameType: GameType, ageGroup: string): boolean {
    const ageGameMapping = {
      starter: ['bubble_letters', 'animal_parade', 'paint_rainbow', 'free_typing', 'lesson'],
      explorer: ['word_warriors', 'space_typer', 'mystery_island', 'free_typing', 'lesson'],
      master: ['code_breaker', 'social_simulator', 'battle_royale', 'free_typing', 'lesson']
    };

    // Allow all games for unknown age groups or let masters play all games
    if (!ageGameMapping[ageGroup] || ageGroup === 'master') {
      return true;
    }

    return ageGameMapping[ageGroup].includes(gameType);
  }
}
