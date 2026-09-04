import { IsString, IsNumber, IsOptional, IsEnum, IsObject, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AgeGroup, Language, AvatarConfig } from '../entities/typequest-profile.entity';

export class CreateProfileDto {
  @ApiProperty({ 
    enum: ['starter', 'explorer', 'master'],
    description: 'Age group for the user' 
  })
  @IsEnum(['starter', 'explorer', 'master'])
  ageGroup: AgeGroup;

  @ApiProperty({ 
    enum: ['es', 'en'],
    description: 'Preferred language for lessons and games' 
  })
  @IsEnum(['es', 'en'])
  preferredLanguage: Language;

  @ApiPropertyOptional({ description: 'Custom avatar configuration' })
  @IsOptional()
  @IsObject()
  avatarConfig?: AvatarConfig;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ description: 'User level', minimum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  level?: number;

  @ApiPropertyOptional({ description: 'User XP', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  xp?: number;

  @ApiPropertyOptional({ description: 'Total time played in minutes', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  totalTimePlayed?: number;

  @ApiPropertyOptional({ 
    description: 'Average accuracy percentage', 
    minimum: 0, 
    maximum: 100 
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  accuracyAverage?: number;

  @ApiPropertyOptional({ description: 'Average WPM', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  wpmAverage?: number;

  @ApiPropertyOptional({ description: 'Current streak in days', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  currentStreak?: number;

  @ApiPropertyOptional({ description: 'Coins earned', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  coins?: number;

  @ApiPropertyOptional({ 
    enum: ['starter', 'explorer', 'master'],
    description: 'Age group for the user' 
  })
  @IsOptional()
  @IsEnum(['starter', 'explorer', 'master'])
  ageGroup?: AgeGroup;

  @ApiPropertyOptional({ 
    enum: ['es', 'en'],
    description: 'Preferred language for lessons and games' 
  })
  @IsOptional()
  @IsEnum(['es', 'en'])
  preferredLanguage?: Language;

  @ApiPropertyOptional({ description: 'Avatar configuration' })
  @IsOptional()
  @IsObject()
  avatarConfig?: AvatarConfig;
}

export class ProfileResponseDto {
  @ApiProperty({ description: 'Profile ID' })
  id: string;

  @ApiProperty({ description: 'User ID' })
  userId: string;

  @ApiProperty({ description: 'User level' })
  level: number;

  @ApiProperty({ description: 'User XP' })
  xp: number;

  @ApiProperty({ description: 'Total time played in minutes' })
  totalTimePlayed: number;

  @ApiProperty({ description: 'Average accuracy percentage' })
  accuracyAverage: number;

  @ApiProperty({ description: 'Average WPM' })
  wpmAverage: number;

  @ApiProperty({ description: 'Current streak in days' })
  currentStreak: number;

  @ApiProperty({ description: 'Coins earned' })
  coins: number;

  @ApiProperty({ enum: ['starter', 'explorer', 'master'] })
  ageGroup: AgeGroup;

  @ApiProperty({ enum: ['es', 'en'] })
  preferredLanguage: Language;

  @ApiProperty({ description: 'Avatar configuration' })
  avatarConfig: AvatarConfig;

  @ApiProperty({ description: 'Last played date' })
  lastPlayedAt: Date;

  @ApiProperty({ description: 'Profile creation date' })
  createdAt: Date;

  @ApiProperty({ description: 'Profile last update date' })
  updatedAt: Date;

  // Virtual properties
  @ApiProperty({ description: 'Daily time limit in seconds' })
  dailyTimeLimit: number;

  @ApiProperty({ description: 'XP needed for next level' })
  nextLevelXP: number;

  @ApiProperty({ description: 'XP progress percentage for current level' })
  xpProgress: number;
}