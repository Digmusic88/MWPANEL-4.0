/**
 * @archivo: birthday-automation.service.ts
 * @módulo: Communications - Birthday Automation System
 * @función: Servicio para automatización de emails de cumpleaños
 * @creado_por: Sistema de Cumpleaños MW Panel 2.0
 * @fecha: 2025-07-14
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { EmailService } from './email.service';
import { NotificationService } from './notification.service';

@Injectable()
export class BirthdayAutomationService implements OnModuleInit {
  private readonly logger = new Logger(BirthdayAutomationService.name);

  constructor(
    private readonly emailService: EmailService,
    private readonly notificationService: NotificationService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  onModuleInit() {
    this.logger.log('Birthday automation initialized');
  }

  /**
   * Cron job que se ejecuta cada minuto para verificar automatizaciones de cumpleaños
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async checkBirthdayAutomations(): Promise<void> {
    try {
      await this.emailService.processBirthdayAutomations();
      await this.processBirthdayReminders();
    } catch (error) {
      this.logger.error('[BirthdayAutomationService] Error in birthday automation cron job:', error);
    }
  }

  /**
   * Procesa recordatorios de cumpleaños para todos los usuarios
   * Se ejecuta una vez al día para notificar a todos sobre cumpleaños del día
   */
  private async processBirthdayReminders(): Promise<void> {
    try {
      const now = new Date();
      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();
      
      // Solo procesar recordatorios a las 09:00 AM para evitar spam
      if (currentHour !== 9 || currentMinute !== 0) {
        return;
      }

      // Buscar usuarios que cumplen años hoy
      const birthdayUsers = await this.getUsersWithBirthdayToday();
      
      if (birthdayUsers.length === 0) {
        this.logger.log('ℹ️ No users have birthdays today');
        return;
      }

      this.logger.log(`🎉 Found ${birthdayUsers.length} user(s) with birthday today`);

      for (const birthdayUser of birthdayUsers) {
        const fullName = [birthdayUser.firstName, birthdayUser.lastName]
          .filter(Boolean)
          .join(' ');
        await this.notificationService.notifyBirthdayReminder(birthdayUser.id, {
          fullName: fullName || 'uno de nosotros',
        });
      }

      this.logger.log(`Birthday reminders processed for ${birthdayUsers.length} user(s)`);

    } catch (error) {
      this.logger.error('Error processing birthday reminders:', error);
    }
  }

  /**
   * Obtiene usuarios que cumplen años hoy
   */
  private async getUsersWithBirthdayToday(): Promise<Array<{
    id: string;
    firstName: string | null;
    lastName: string | null;
  }>> {
    return this.userRepository
      .createQueryBuilder('user')
      .innerJoin('user.profile', 'profile')
      .select('user.id', 'id')
      .addSelect('profile.firstName', 'firstName')
      .addSelect('profile.lastName', 'lastName')
      .where('user.isActive = :isActive', { isActive: true })
      .andWhere('profile.dateOfBirth IS NOT NULL')
      .andWhere("TO_CHAR(profile.dateOfBirth, 'MM-DD') = TO_CHAR(CURRENT_DATE, 'MM-DD')")
      .getRawMany();
  }
}
