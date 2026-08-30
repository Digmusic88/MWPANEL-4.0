/**
 * @archivo: assignments.module.ts
 * @módulo: Assignments
 * @función: Módulo principal del sistema de asignaciones rediseñado
 * @proyecto: MW Panel 2.0 - Sistema de Asignaciones Rediseñado
 * @fecha: 9 de agosto de 2025
 * @version: 1.0.0
 * 
 * DESCRIPCIÓN:
 * Módulo NestJS que integra todo el sistema de asignaciones enterprise-grade.
 * Incluye entidades, servicios, controladores, guards y configuraciones.
 * 
 * CARACTERÍSTICAS:
 * - Sistema de campañas multi-target
 * - Tracking de progreso avanzado
 * - Analytics y reportes
 * - Validación y permisos granulares
 * - Integración con notificaciones
 * 
 * ESTADO: NUEVA IMPLEMENTACIÓN - STEP 2.3
 */

import { Module, forwardRef, MiddlewareConsumer } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

// === ENTIDADES ===
import { AssignmentCampaign } from './entities/assignment-campaign.entity';
import { CampaignResource } from './entities/campaign-resource.entity';
import { CampaignTarget } from './entities/campaign-target.entity';
import { AssignmentProgress } from './entities/assignment-progress.entity';
// import { ProgressActivity } from './entities/progress-activity.entity'; // Entity not found

// === SERVICIOS ===
import { AssignmentCampaignService } from './services/assignment-campaign.service';
import { ProgressTrackingService } from './services/progress-tracking.service';

// === CONTROLADORES ===
import { AssignmentCampaignController } from './controllers/assignment-campaign.controller';
import { ProgressTrackingController } from './controllers/progress-tracking.controller';

// === MIDDLEWARE ===
import { AssignmentRateLimitMiddleware } from './middleware/assignment-rate-limit.middleware';
// import { AuditLogInterceptor } from './interceptors/audit-log.interceptor'; // DISABLED - Audit system removed

// === MÓDULOS RELACIONADOS ===
import { UsersModule } from '../users/users.module';
import { EducationalResourcesModule } from '../educational-resources/educational-resources.module';
import { Student } from '../students/entities/student.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { Subject } from '../students/entities/subject.entity';
import { EducationalLevel } from '../students/entities/educational-level.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { TeacherAccessModule } from '../../common/teacher-access/teacher-access.module';
import { FamilyAccessModule } from '../../common/family-access/family-access.module';

@Module({
  imports: [
    // Configuración TypeORM para todas las entidades del módulo
    TypeOrmModule.forFeature([
      AssignmentCampaign,
      CampaignResource,
      CampaignTarget,
      AssignmentProgress,
      Student,
      ClassGroup,
      Subject,
      EducationalLevel,
      SubjectAssignment,
      // ProgressActivity, // Entity not found
    ]),
    
    // Módulos relacionados - usando forwardRef para evitar dependencias circulares
    forwardRef(() => UsersModule),
    forwardRef(() => EducationalResourcesModule),
    TeacherAccessModule,
    FamilyAccessModule,
  ],
  
  providers: [
    // === SERVICIOS DE NEGOCIO ===
    AssignmentCampaignService,
    ProgressTrackingService,
    
    // TODO: Servicios futuros a implementar
    // NotificationService,
    // AnalyticsService,
    // ReportingService,
    // AlertService,
  ],
  
  controllers: [
    // === CONTROLADORES REST ===
    AssignmentCampaignController,
    ProgressTrackingController,
    
    // TODO: Controladores futuros
    // AnalyticsController,
    // ReportsController,
  ],
  
  exports: [
    // === SERVICIOS EXPORTADOS ===
    // Otros módulos pueden usar estos servicios
    AssignmentCampaignService,
    ProgressTrackingService,
    
    // === REPOSITORIOS EXPORTADOS ===
    // Para uso directo en otros módulos si es necesario
    TypeOrmModule,
  ],
})
export class AssignmentsModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(AssignmentRateLimitMiddleware)
      .forRoutes(
        'assignments/campaigns',
        'assignments/progress',
        'assignments/analytics',
        'assignments/reports'
      );
  }
  
  constructor() {
  }
}
