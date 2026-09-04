import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { TypeQuestProfile } from './typequest-profile.entity';

export type GameType = 
  | 'bubble_letters' 
  | 'animal_parade' 
  | 'paint_rainbow'
  | 'word_warriors' 
  | 'space_typer' 
  | 'mystery_island'
  | 'code_breaker' 
  | 'social_simulator' 
  | 'battle_royale'
  | 'free_typing'
  | 'lesson';

export type Language = 'es' | 'en';

@Entity('typequest_sessions')
export class TypeQuestSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => TypeQuestProfile, profile => profile.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'profile_id', referencedColumnName: 'id' })
  profile: TypeQuestProfile;

  @Column({ name: 'profile_id', nullable: true })
  profileId: string;

  @Column({ name: 'game_type' })
  gameType: GameType;

  @Column({ type: 'varchar', length: 2 })
  language: Language;

  @Column({ name: 'start_time', type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  startTime: Date;

  @Column({ name: 'end_time', type: 'timestamp', nullable: true })
  endTime: Date;

  @Column({ type: 'int', default: 0 })
  duration: number; // in seconds

  @Column({ name: 'wpm_average', type: 'decimal', precision: 5, scale: 2, default: 0.00 })
  wpmAverage: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 100.00 })
  accuracy: number;

  @Column({ name: 'errors_count', type: 'int', default: 0 })
  errorsCount: number;

  @Column({ name: 'characters_typed', type: 'int', default: 0 })
  charactersTyped: number;

  @Column({ name: 'words_completed', type: 'int', default: 0 })
  wordsCompleted: number;

  @Column({ name: 'xp_earned', type: 'int', default: 0 })
  xpEarned: number;

  @Column({ name: 'coins_earned', type: 'int', default: 0 })
  coinsEarned: number;

  @Column({ type: 'boolean', default: false })
  completed: boolean;

  @Column({ name: 'lesson_id', nullable: true })
  lessonId: string;

  @Column({ name: 'session_data', type: 'jsonb', nullable: true })
  sessionData: any; // Additional game-specific data

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  // Helper methods
  calculateDuration(): number {
    if (this.endTime) {
      return Math.floor((this.endTime.getTime() - this.startTime.getTime()) / 1000);
    }
    return Math.floor((new Date().getTime() - this.startTime.getTime()) / 1000);
  }

  calculateWPM(): number {
    const minutes = this.duration / 60;
    if (minutes === 0) return 0;
    return Math.round((this.wordsCompleted / minutes) * 100) / 100;
  }

  calculateAccuracy(): number {
    if (this.charactersTyped === 0) return 100;
    const correctChars = this.charactersTyped - this.errorsCount;
    return Math.round((correctChars / this.charactersTyped) * 10000) / 100;
  }

  calculateXPEarned(): number {
    let baseXP = 0;

    // Base XP for time played (1 XP per minute)
    baseXP += Math.floor(this.duration / 60);

    // Bonus XP for accuracy
    if (this.accuracy >= 95) baseXP += 10;
    else if (this.accuracy >= 90) baseXP += 5;
    else if (this.accuracy >= 80) baseXP += 2;

    // Bonus XP for speed
    if (this.wpmAverage >= 60) baseXP += 15;
    else if (this.wpmAverage >= 40) baseXP += 10;
    else if (this.wpmAverage >= 25) baseXP += 5;

    // Completion bonus
    if (this.completed) baseXP += 5;

    return baseXP;
  }

  calculateCoinsEarned(): number {
    let coins = 0;

    // Base coins for time played
    coins += Math.floor(this.duration / 120); // 1 coin per 2 minutes

    // Accuracy bonus
    if (this.accuracy >= 95) coins += 5;
    else if (this.accuracy >= 90) coins += 3;
    else if (this.accuracy >= 80) coins += 1;

    // Speed bonus
    if (this.wpmAverage >= 50) coins += 5;
    else if (this.wpmAverage >= 30) coins += 3;
    else if (this.wpmAverage >= 20) coins += 1;

    return coins;
  }

  finalize(): void {
    this.endTime = new Date();
    this.duration = this.calculateDuration();
    this.wpmAverage = this.calculateWPM();
    this.accuracy = this.calculateAccuracy();
    this.xpEarned = this.calculateXPEarned();
    this.coinsEarned = this.calculateCoinsEarned();
    this.completed = true;
  }

  getGameDisplayName(): string {
    const gameNames = {
      bubble_letters: 'Bubble Letters',
      animal_parade: 'Animal Parade',
      paint_rainbow: 'Paint the Rainbow',
      word_warriors: 'Word Warriors',
      space_typer: 'Space Typer',
      mystery_island: 'Mystery Island',
      code_breaker: 'Code Breaker',
      social_simulator: 'Social Simulator',
      battle_royale: 'Battle Royale Types',
      free_typing: 'Free Typing',
      lesson: 'Typing Lesson'
    };
    return gameNames[this.gameType] || this.gameType;
  }

  isAgeAppropriate(ageGroup: string): boolean {
    const ageGameMapping = {
      starter: ['bubble_letters', 'animal_parade', 'paint_rainbow', 'free_typing', 'lesson'],
      explorer: ['word_warriors', 'space_typer', 'mystery_island', 'free_typing', 'lesson'],
      master: ['code_breaker', 'social_simulator', 'battle_royale', 'free_typing', 'lesson']
    };
    
    return ageGameMapping[ageGroup]?.includes(this.gameType) || false;
  }
}