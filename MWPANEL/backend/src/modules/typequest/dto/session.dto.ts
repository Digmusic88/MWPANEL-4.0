import { IsString, IsNumber, IsOptional, IsEnum, IsObject, IsBoolean, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GameType, Language } from '../entities/typequest-session.entity';

export class StartSessionDto {
  @ApiProperty({ 
    enum: [
      'bubble_letters', 'animal_parade', 'paint_rainbow',
      'word_warriors', 'space_typer', 'mystery_island',
      'code_breaker', 'social_simulator', 'battle_royale',
      'free_typing', 'lesson'
    ],
    description: 'Type of game to start' 
  })
  @IsEnum([
    'bubble_letters', 'animal_parade', 'paint_rainbow',
    'word_warriors', 'space_typer', 'mystery_island',
    'code_breaker', 'social_simulator', 'battle_royale',
    'free_typing', 'lesson'
  ])
  gameType: GameType;

  @ApiProperty({ 
    enum: ['es', 'en'],
    description: 'Language for the session' 
  })
  @IsEnum(['es', 'en'])
  language: Language;

  @ApiPropertyOptional({ description: 'Lesson ID if starting a lesson' })
  @IsOptional()
  @IsString()
  lessonId?: string;

  @ApiPropertyOptional({ description: 'Additional session data' })
  @IsOptional()
  @IsObject()
  sessionData?: any;
}

export class UpdateSessionDto {
  @ApiPropertyOptional({ description: 'Session duration in seconds', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  duration?: number;

  @ApiPropertyOptional({ description: 'Average WPM', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  wpmAverage?: number;

  @ApiPropertyOptional({ 
    description: 'Accuracy percentage', 
    minimum: 0, 
    maximum: 100 
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  accuracy?: number;

  @ApiPropertyOptional({ description: 'Number of errors', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  errorsCount?: number;

  @ApiPropertyOptional({ description: 'Characters typed', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  charactersTyped?: number;

  @ApiPropertyOptional({ description: 'Words completed', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  wordsCompleted?: number;

  @ApiPropertyOptional({ description: 'Additional session data' })
  @IsOptional()
  @IsObject()
  sessionData?: any;
}

export class EndSessionDto {
  @ApiProperty({ description: 'Final session duration in seconds', minimum: 0 })
  @IsNumber()
  @Min(0)
  duration: number;

  @ApiProperty({ description: 'Final average WPM', minimum: 0 })
  @IsNumber()
  @Min(0)
  wpmAverage: number;

  @ApiProperty({ 
    description: 'Final accuracy percentage', 
    minimum: 0, 
    maximum: 100 
  })
  @IsNumber()
  @Min(0)
  @Max(100)
  accuracy: number;

  @ApiProperty({ description: 'Total errors count', minimum: 0 })
  @IsNumber()
  @Min(0)
  errorsCount: number;

  @ApiProperty({ description: 'Total characters typed', minimum: 0 })
  @IsNumber()
  @Min(0)
  charactersTyped: number;

  @ApiProperty({ description: 'Total words completed', minimum: 0 })
  @IsNumber()
  @Min(0)
  wordsCompleted: number;

  @ApiPropertyOptional({ description: 'Whether session was completed successfully' })
  @IsOptional()
  @IsBoolean()
  completed?: boolean;

  @ApiPropertyOptional({ description: 'Final session data' })
  @IsOptional()
  @IsObject()
  sessionData?: any;
}

export class SessionResponseDto {
  @ApiProperty({ description: 'Session ID' })
  id: string;

  @ApiProperty({ description: 'User ID' })
  userId: string;

  @ApiProperty({ description: 'Game type' })
  gameType: GameType;

  @ApiProperty({ description: 'Session language' })
  language: Language;

  @ApiProperty({ description: 'Session start time' })
  startTime: Date;

  @ApiPropertyOptional({ description: 'Session end time' })
  endTime?: Date;

  @ApiProperty({ description: 'Session duration in seconds' })
  duration: number;

  @ApiProperty({ description: 'Average WPM' })
  wpmAverage: number;

  @ApiProperty({ description: 'Accuracy percentage' })
  accuracy: number;

  @ApiProperty({ description: 'Errors count' })
  errorsCount: number;

  @ApiProperty({ description: 'Characters typed' })
  charactersTyped: number;

  @ApiProperty({ description: 'Words completed' })
  wordsCompleted: number;

  @ApiProperty({ description: 'XP earned' })
  xpEarned: number;

  @ApiProperty({ description: 'Coins earned' })
  coinsEarned: number;

  @ApiProperty({ description: 'Whether session was completed' })
  completed: boolean;

  @ApiPropertyOptional({ description: 'Lesson ID if applicable' })
  lessonId?: string;

  @ApiPropertyOptional({ description: 'Additional session data' })
  sessionData?: any;

  @ApiProperty({ description: 'Session creation date' })
  createdAt: Date;
}

export class SessionStatsDto {
  @ApiProperty({ description: 'Current WPM' })
  wpm: number;

  @ApiProperty({ description: 'Current accuracy percentage' })
  accuracy: number;

  @ApiProperty({ description: 'Current errors count' })
  errorsCount: number;

  @ApiProperty({ description: 'Characters typed so far' })
  charactersTyped: number;

  @ApiProperty({ description: 'Time elapsed in seconds' })
  timeElapsed: number;

  @ApiProperty({ description: 'Current correct character streak' })
  currentStreak: number;
}