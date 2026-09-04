import { Allow, IsArray, IsBoolean, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { LessonQuizQuestionType } from '../entities/lesson-quiz-question.entity';

export class LessonQuizQuestionDto {
  @IsOptional() @IsUUID() id?: string;
  @IsString() @IsNotEmpty() prompt: string;
  @Allow() type: LessonQuizQuestionType;
  @IsObject() options: Record<string, unknown>;
  @Allow() correctAnswer: unknown;
  @IsOptional() @IsString() explanation?: string;
  @IsNumber() @Min(0.01) @Max(1000) points: number;
  @IsOptional() @IsBoolean() ignoreAccents?: boolean;
  @IsOptional() @IsBoolean() caseSensitive?: boolean;
}

export class SaveLessonQuizDto {
  @IsString() @IsNotEmpty() title: string;
  @IsOptional() @IsString() instructions?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => LessonQuizQuestionDto)
  questions: LessonQuizQuestionDto[];
}

export class StartLessonQuizDto {
  @IsUUID() taskId: string;
  @IsOptional() @IsBoolean() mediaStarted?: boolean;
}

export class LessonQuizTelemetryDto {
  @IsOptional() @IsInt() @Min(0) mediaWatchedSeconds?: number;
  @IsOptional() @IsInt() @Min(0) mediaDurationSeconds?: number;
  @IsOptional() @IsInt() @Min(0) pauseCount?: number;
  @IsOptional() @IsInt() @Min(0) seekForwardSeconds?: number;
  @IsOptional() @IsInt() @Min(0) focusLossCount?: number;
  @IsOptional() @IsNumber() @Min(0.25) @Max(4) maxPlaybackRate?: number;
}

export class SubmitLessonQuizDto {
  @IsUUID() taskId: string;
  @IsObject() answers: Record<string, unknown>;
  @IsOptional() @ValidateNested() @Type(() => LessonQuizTelemetryDto)
  telemetry?: LessonQuizTelemetryDto;
}
