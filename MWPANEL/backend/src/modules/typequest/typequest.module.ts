import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeQuestProfile } from './entities/typequest-profile.entity';
import { TypeQuestSession } from './entities/typequest-session.entity';
import { TypeQuestDailyStats } from './entities/typequest-daily-stats.entity';
import { TypeQuestDailyChallenge } from './entities/typequest-daily-challenge.entity';
import { TypeQuestPracticeDay } from './entities/typequest-practice-day.entity';
import { User } from '../users/entities/user.entity';
import { Student } from '../students/entities/student.entity';
import { EducationalLevel } from '../students/entities/educational-level.entity';
import { Family, FamilyStudent } from '../users/entities/family.entity';
import { TypeQuestController } from './typequest.controller';
import { EducationalLevelGuard } from './guards/educational-level.guard';
import { TypeQuestSyncController } from './controllers/sync.controller';
import { TypeQuestAccessController } from './controllers/access.controller';
import { TypeQuestService } from './typequest.service';
import { TypeQuestProfileService } from './services/typequest-profile.service';
import { TypeQuestSessionService } from './services/typequest-session.service';
import { TypeQuestStatsService } from './services/typequest-stats.service';
import { TypeQuestPracticeDayService } from './services/typequest-practice-day.service';
import { UsersModule } from '../users/users.module';
import { StudentsModule } from '../students/students.module';
import { FamiliesModule } from '../families/families.module';
import { AnthropicService } from '../../services/ai/anthropic.service';
import { AICacheService } from '../../services/ai/ai-cache.service';
import { AIContentService } from '../../services/ai/ai-content.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TypeQuestProfile,
      TypeQuestSession,
      TypeQuestDailyStats,
      TypeQuestDailyChallenge,
      TypeQuestPracticeDay,
      User,
      Student,
      EducationalLevel,
      Family,
      FamilyStudent,
    ]),
    UsersModule,
    StudentsModule,
    FamiliesModule,
  ],
  controllers: [
    TypeQuestController,
    TypeQuestSyncController,
    TypeQuestAccessController,
  ],
  providers: [
    TypeQuestService,
    TypeQuestProfileService,
    TypeQuestSessionService,
    TypeQuestStatsService,
    TypeQuestPracticeDayService,
    EducationalLevelGuard,
    AnthropicService,
    AICacheService,
    AIContentService,
  ],
  exports: [
    TypeQuestService,
    TypeQuestProfileService,
    TypeQuestSessionService,
    TypeQuestStatsService,
    TypeQuestPracticeDayService,
    AnthropicService,
    AICacheService,
    AIContentService,
  ],
})
export class TypeQuestModule {}