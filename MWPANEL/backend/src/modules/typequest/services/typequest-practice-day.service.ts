import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TypeQuestPracticeDay } from '../entities/typequest-practice-day.entity';

@Injectable()
export class TypeQuestPracticeDayService {
  constructor(
    @InjectRepository(TypeQuestPracticeDay)
    private readonly practiceDayRepository: Repository<TypeQuestPracticeDay>,
  ) {}

  /**
   * Marca el día actual como practicado para un usuario
   * Si ya está marcado, no hace nada
   */
  async markTodayAsPracticed(userId: string): Promise<boolean> {
    const today = TypeQuestPracticeDay.getTodayKey();
    
    // Verificar si ya existe el registro para hoy
    const existingRecord = await this.practiceDayRepository.findOne({
      where: { userId, date: today }
    });

    if (existingRecord) {
      return false; // No es un nuevo día de práctica
    }

    // Crear nuevo registro
    const practiceDay = this.practiceDayRepository.create({
      userId,
      date: today,
      practiced: true
    });

    await this.practiceDayRepository.save(practiceDay);
    return true; // Es un nuevo día de práctica
  }

  /**
   * Calcula la racha actual del usuario basándose en días consecutivos
   * Lógica simple: contar días consecutivos desde hoy hacia atrás
   */
  async calculateCurrentStreak(userId: string): Promise<number> {
    const today = new Date();
    let streak = 0;
    let currentDate = new Date(today);

    // Empezar desde hoy y ir hacia atrás
    while (true) {
      const dateKey = currentDate.toISOString().split('T')[0];
      
      // Verificar si existe el registro para esta fecha
      const practiceRecord = await this.practiceDayRepository.findOne({
        where: { userId, date: dateKey }
      });

      if (practiceRecord && practiceRecord.practiced) {
        streak++;
      } else {
        // No hay registro para este día, se rompe la racha
        break;
      }

      // Ir al día anterior
      currentDate.setDate(currentDate.getDate() - 1);
      
      // Límite de seguridad: no buscar más allá de 365 días
      if (streak > 365) {
        break;
      }
    }

    return streak;
  }

  /**
   * Obtiene todos los días de práctica de un usuario
   */
  async getUserPracticeDays(userId: string, limit: number = 30): Promise<TypeQuestPracticeDay[]> {
    return this.practiceDayRepository.find({
      where: { userId },
      order: { date: 'DESC' },
      take: limit
    });
  }

  /**
   * Verifica si el usuario practicó hoy
   */
  async hasPracticedToday(userId: string): Promise<boolean> {
    const today = TypeQuestPracticeDay.getTodayKey();
    const practiceRecord = await this.practiceDayRepository.findOne({
      where: { userId, date: today }
    });

    return practiceRecord ? practiceRecord.practiced : false;
  }

  /**
   * Obtiene estadísticas de práctica de un usuario
   */
  async getPracticeStats(userId: string): Promise<{
    currentStreak: number;
    totalDaysPracticed: number;
    hasToday: boolean;
    lastPracticeDate: string | null;
  }> {
    const [currentStreak, totalDaysPracticed, hasToday] = await Promise.all([
      this.calculateCurrentStreak(userId),
      this.practiceDayRepository.count({ where: { userId } }),
      this.hasPracticedToday(userId)
    ]);

    // Obtener último día de práctica
    const lastPractice = await this.practiceDayRepository.findOne({
      where: { userId },
      order: { date: 'DESC' }
    });

    return {
      currentStreak,
      totalDaysPracticed,
      hasToday,
      lastPracticeDate: lastPractice ? lastPractice.date : null
    };
  }
}
