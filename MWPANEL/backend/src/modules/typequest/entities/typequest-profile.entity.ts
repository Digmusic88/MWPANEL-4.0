/**
 * @archivo: typequest-profile.entity.ts
 * @módulo: TypeQuest (Sistema de Gamificación de Mecanografía)
 * @función: Perfiles de usuario para el juego de mecanografía integrado
 * @crítico: SÍ - Núcleo del sistema TypeQuest integrado con MW Panel
 * @dependencias: User, TypeQuestSession, TypeQuestDailyStats
 * @no_modificar: AgeGroup types sin revisar sistema de lecciones
 * @relacionado_con: typequest-session.entity.ts, user.entity.ts
 */

/**
 * TABLA: typequest_profiles
 * USO ACTUAL: Perfiles de ESTUDIANTES para TypeQuest (juego de mecanografía)
 * NO USAR PARA: Datos académicos o evaluaciones formales
 * RELACIONES: 
 *   - users (N:1) - Usuario del sistema MW Panel
 *   - typequest_sessions (1:N) - Sesiones de juego
 *   - typequest_daily_stats (1:N) - Estadísticas diarias
 * CRÍTICO: Integración MW Panel ↔ TypeQuest
 * 
 * INTEGRACIÓN CON MW PANEL:
 * - Solo estudiantes de Primaria/Secundaria acceden
 * - Progreso visible en dashboard profesor/familia
 * - Tiempo limitado a 20 minutos diarios
 * - Sincronización automática de datos
 */

import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { TypeQuestSession } from './typequest-session.entity';
import { TypeQuestDailyStats } from './typequest-daily-stats.entity';

// CRÍTICO: AgeGroup - Define niveles de dificultad según edad (6-15 años)
// USADO POR: TypeQuestService, contenido adaptativo, sistema de lecciones
// NOTA: Si se modifica, revisar algoritmo de generación de contenido
/**
 * GRUPOS DE EDAD TYPEQUEST - NOMENCLATURA FIJA
 * 
 * starter: 6-8 años (contenido básico, palabras simples)
 * explorer: 9-11 años (contenido intermedio, frases cortas)
 * master: 12-15 años (contenido avanzado, textos complejos)
 * 
 * VINCULADO A:
 * - Algoritmo de dificultad adaptativa
 * - Generación de contenido por IA
 * - Sistema de 180 lecciones curriculum
 */
export type AgeGroup = 'starter' | 'explorer' | 'master';

// CRÍTICO: Language - Idiomas soportados en TypeQuest
// USADO POR: Generación de contenido, teclado virtual, estadísticas
export type Language = 'es' | 'en';

export interface AvatarConfig {
  base: string;
  hair: string;
  clothes: string;
  accessories: string[];
  colors: {
    skin: string;
    hair: string;
    clothes: string;
  };
}

@Entity('typequest_profiles')
export class TypeQuestProfile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'int', default: 1 })
  level: number;

  @Column({ type: 'int', default: 0 })
  xp: number;

  @Column({ name: 'total_time_played', type: 'int', default: 0 })
  totalTimePlayed: number; // in minutes

  @Column({ name: 'accuracy_average', type: 'decimal', precision: 5, scale: 2, default: 100.00 })
  accuracyAverage: number; // percentage

  @Column({ name: 'wpm_average', type: 'decimal', precision: 5, scale: 2, default: 0.00 })
  wpmAverage: number; // words per minute

  @Column({ name: 'current_streak', type: 'int', default: 0 })
  currentStreak: number; // days

  @Column({ type: 'int', default: 0 })
  coins: number;

  @Column({ name: 'age_group', type: 'varchar', default: 'explorer' })
  ageGroup: AgeGroup;

  @Column({ name: 'preferred_language', type: 'varchar', length: 2, default: 'es' })
  preferredLanguage: Language;

  @Column({ name: 'avatar_config', type: 'jsonb', default: {} })
  avatarConfig: AvatarConfig;

  @Column({ name: 'last_played_at', type: 'timestamp', nullable: true })
  lastPlayedAt: Date;

  @Column({ name: 'last_streak_update', type: 'timestamp', nullable: true })
  lastStreakUpdate: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  // Relations
  @OneToMany(() => TypeQuestSession, session => session.profile)
  sessions: TypeQuestSession[];

  @OneToMany(() => TypeQuestDailyStats, stats => stats.profile)
  dailyStats: TypeQuestDailyStats[];

  // Virtual properties
  get dailyTimeLimit(): number {
    return 20 * 60; // 20 minutes in seconds
  }

  get nextLevelXP(): number {
    return this.level * 100; // 100 XP per level
  }

  get xpProgress(): number {
    const currentLevelXP = (this.level - 1) * 100;
    const xpInCurrentLevel = this.xp - currentLevelXP;
    return (xpInCurrentLevel / 100) * 100; // percentage
  }

  // Helper methods
  canLevelUp(): boolean {
    return this.xp >= this.nextLevelXP;
  }

  addXP(amount: number): void {
    this.xp += amount;
    while (this.canLevelUp()) {
      this.level++;
    }
  }

  addCoins(amount: number): void {
    this.coins += amount;
  }

  updatePlayTime(minutes: number): void {
    this.totalTimePlayed += minutes;
    this.lastPlayedAt = new Date();
  }

  updateAverages(newWpm: number, newAccuracy: number): void {
    // Simple moving average - could be improved with weighted average
    const alpha = 0.1; // Learning rate
    this.wpmAverage = this.wpmAverage * (1 - alpha) + newWpm * alpha;
    this.accuracyAverage = this.accuracyAverage * (1 - alpha) + newAccuracy * alpha;
  }

  getThemeForAge(): string {
    switch (this.ageGroup) {
      case 'starter':
        return 'fantasy-cartoon';
      case 'explorer':
        return 'adventure-quest';
      case 'master':
        return 'cyber-future';
      default:
        return 'adventure-quest';
    }
  }

  getDefaultAvatarConfig(): AvatarConfig {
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
}