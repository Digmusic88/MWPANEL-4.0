import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TypeQuestProfile, AgeGroup, Language } from '../entities/typequest-profile.entity';
import { CreateProfileDto, UpdateProfileDto } from '../dto/profile.dto';
import { TypeQuestPracticeDayService } from './typequest-practice-day.service';

@Injectable()
export class TypeQuestProfileService {
  constructor(
    @InjectRepository(TypeQuestProfile)
    private readonly profileRepository: Repository<TypeQuestProfile>,
    private readonly practiceDayService: TypeQuestPracticeDayService,
  ) {}

  async findByUserId(userId: string): Promise<TypeQuestProfile | null> {
    return this.profileRepository.findOne({
      where: { userId },
      relations: ['user']
    });
  }

  async getProfile(userId: string): Promise<TypeQuestProfile | null> {
    return this.findByUserId(userId);
  }

  async findAll(): Promise<TypeQuestProfile[]> {
    return this.profileRepository.find({
      relations: ['user']
    });
  }

  async getAllActiveProfiles(): Promise<TypeQuestProfile[]> {
    return this.profileRepository.find({
      relations: ['user'],
      where: {
        user: {
          isActive: true
        }
      }
    });
  }

  async create(userId: string, createProfileDto: CreateProfileDto): Promise<TypeQuestProfile> {
    // Check if profile already exists
    const existingProfile = await this.findByUserId(userId);
    if (existingProfile) {
      throw new ConflictException('TypeQuest profile already exists for this user');
    }

    const profile = this.profileRepository.create({
      userId,
      ageGroup: createProfileDto.ageGroup,
      preferredLanguage: createProfileDto.preferredLanguage,
      avatarConfig: createProfileDto.avatarConfig || this.getDefaultAvatarConfig(),
      level: 1,
      xp: 0,
      totalTimePlayed: 0,
      accuracyAverage: 100.0,
      wpmAverage: 0.0,
      currentStreak: 0,
      coins: 0,
    });

    return this.profileRepository.save(profile);
  }

  async update(userId: string, updateProfileDto: UpdateProfileDto): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    // Update only provided fields
    Object.keys(updateProfileDto).forEach(key => {
      if (updateProfileDto[key] !== undefined) {
        profile[key] = updateProfileDto[key];
      }
    });

    // Ensure level is correct based on XP
    if (updateProfileDto.xp !== undefined) {
      profile.level = this.calculateLevel(profile.xp);
    }

    return this.profileRepository.save(profile);
  }

  async addXP(userId: string, xpAmount: number): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    profile.xp += xpAmount;
    profile.level = this.calculateLevel(profile.xp);

    return this.profileRepository.save(profile);
  }

  async addCoins(userId: string, coinAmount: number): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    profile.coins += coinAmount;
    return this.profileRepository.save(profile);
  }

  async updatePlayTime(userId: string, minutesPlayed: number): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    profile.totalTimePlayed += minutesPlayed;
    profile.lastPlayedAt = new Date();

    return this.profileRepository.save(profile);
  }

  async updateAverages(userId: string, newWpm: number, newAccuracy: number): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    // Use more responsive exponential moving average with alpha = 0.3
    // This gives more weight to recent performance while still considering history
    const alpha = 0.3;
    profile.wpmAverage = profile.wpmAverage * (1 - alpha) + newWpm * alpha;
    profile.accuracyAverage = profile.accuracyAverage * (1 - alpha) + newAccuracy * alpha;

    return this.profileRepository.save(profile);
  }

  async addStars(userId: string, starsEarned: number): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    // For now, we'll track stars through session data instead of a separate column
    // This method exists for future use when totalStars column is available
    return this.profileRepository.save(profile);
  }

  async updateStreak(userId: string): Promise<TypeQuestProfile> {
    const profile = await this.findByUserId(userId);
    if (!profile) {
      throw new NotFoundException('TypeQuest profile not found');
    }

    // Step 1: Mark today as practiced (simple logic)
    // Si ya está marcado, no cuenta como nuevo día
    const isNewPracticeDay = await this.practiceDayService.markTodayAsPracticed(userId);
    
    if (!isNewPracticeDay) {
      return profile;
    }

    // Step 2: Calculate current streak from practice days table
    // Lógica simple: contar días consecutivos desde hoy hacia atrás
    const currentStreak = await this.practiceDayService.calculateCurrentStreak(userId);
    // Step 3: Update profile with new streak
    profile.currentStreak = currentStreak;
    profile.lastPlayedAt = new Date();
    profile.lastStreakUpdate = new Date();

    return this.profileRepository.save(profile);
  }

  async getLeaderboard(
    ageGroup?: AgeGroup,
    classGroupId?: string,
    limit: number = 50
  ): Promise<TypeQuestProfile[]> {
    const queryBuilder = this.profileRepository
      .createQueryBuilder('profile')
      .leftJoinAndSelect('profile.user', 'user')
      .orderBy('profile.level', 'DESC')
      .addOrderBy('profile.xp', 'DESC')
      .limit(limit);

    if (ageGroup) {
      queryBuilder.andWhere('profile.ageGroup = :ageGroup', { ageGroup });
    }

    if (classGroupId) {
      // Assuming user has a relation to student which has classGroupId
      queryBuilder
        .leftJoin('user.student', 'student')
        .andWhere('student.classGroupId = :classGroupId', { classGroupId });
    }

    return queryBuilder.getMany();
  }

  async getProfilesByAgeGroup(ageGroup: AgeGroup): Promise<TypeQuestProfile[]> {
    return this.profileRepository.find({
      where: { ageGroup },
      relations: ['user'],
      order: { level: 'DESC', xp: 'DESC' }
    });
  }

  async delete(userId: string): Promise<void> {
    const result = await this.profileRepository.delete({ userId });
    if (result.affected === 0) {
      throw new NotFoundException('TypeQuest profile not found');
    }
  }

  // Helper methods
  private calculateLevel(xp: number): number {
    return Math.floor(xp / 100) + 1;
  }

  private getDefaultAvatarConfig() {
    return {
      base: 'default',
      hair: 'default',
      clothes: 'default',
      accessories: [],
      colors: {
        skin: '#fdbcb4',
        hair: '#8b4513',
        clothes: '#4169e1'
      }
    };
  }

  // Age group determination helper
  static determineAgeGroup(dateOfBirth: Date): AgeGroup {
    const age = new Date().getFullYear() - dateOfBirth.getFullYear();
    
    if (age <= 8) return 'starter';
    if (age <= 11) return 'explorer';
    return 'master';
  }

  // Game recommendations based on age group
  getRecommendedGames(ageGroup: AgeGroup): string[] {
    const gamesByAge = {
      starter: ['bubble_letters', 'animal_parade', 'paint_rainbow', 'free_typing', 'lesson'],
      explorer: ['word_warriors', 'space_typer', 'mystery_island', 'free_typing', 'lesson'],
      master: ['code_breaker', 'social_simulator', 'battle_royale', 'free_typing', 'lesson']
    };

    return gamesByAge[ageGroup] || gamesByAge.explorer;
  }

  // NEW METHOD: Get students with TypeQuest profiles for leaderboards
  async getStudentsWithProfiles(classId?: string): Promise<any[]> {
    try {
      const queryBuilder = this.profileRepository
        .createQueryBuilder('profile')
        .leftJoinAndSelect('profile.user', 'user')
        .leftJoinAndSelect('user.profile', 'userProfile')
        .where('user.role = :role', { role: 'student' })
        .andWhere('user.isActive = :isActive', { isActive: true })
        .andWhere('profile.id IS NOT NULL'); // Only users with TypeQuest profiles

      // For now, skip class filtering since we don't have the student relation properly set up
      // This will be improved later when we have proper database relations
      // if (classId) {
      //   queryBuilder.andWhere('student.classGroupId = :classId', { classId });
      // }

      const profiles = await queryBuilder.getMany();

      // Transform to the format expected by leaderboards
      const studentsWithProfiles = profiles.map(profile => ({
        user: {
          id: profile.user.id,
          username: profile.user.profile?.firstName || profile.user.email,
          firstName: profile.user.profile?.firstName || 'Unknown',
          lastName: profile.user.profile?.lastName || 'User',
          email: profile.user.email,
          role: profile.user.role
        },
        profile: {
          id: profile.id,
          level: profile.level,
          xp: profile.xp,
          coins: profile.coins,
          wpmAverage: profile.wpmAverage,
          wpmBest: profile.wpmAverage, // Use wpmAverage as best for now
          accuracyAverage: profile.accuracyAverage,
          accuracyBest: profile.accuracyAverage, // Use accuracyAverage as best for now
          totalTimePlayed: profile.totalTimePlayed,
          totalSessions: 0, // Will be calculated from sessions
          currentStreak: profile.currentStreak,
          lastActiveDate: profile.lastPlayedAt,
          ageGroup: profile.ageGroup,
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt
        },
        classId: null, // Will be populated when we have student relation
        className: 'Sin clase',
        educationalLevel: 'Unknown',
        level: profile.level // Duplicate for easier access
      }));

      return studentsWithProfiles;
    } catch (error) {
      console.error('❌ Error in getStudentsWithProfiles:', error);
      throw error;
    }
  }
}
