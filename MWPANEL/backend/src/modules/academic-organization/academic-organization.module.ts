import { Module } from '@nestjs/common';
import { FamilyAccessModule } from '../../common/family-access/family-access.module';
import { CommunicationsModule } from '../communications/communications.module';
import { AcademicOrganizationController } from './academic-organization.controller';
import { AcademicCalendarController } from './academic-calendar.controller';
import { AcademicCommandSupportService } from './services/academic-command-support.service';
import { AcademicConflictEngineService } from './services/academic-conflict-engine.service';
import { AcademicBulkMembershipService } from './services/academic-bulk-membership.service';
import { AcademicLifecycleService } from './services/academic-lifecycle.service';
import { AcademicOrganizationService } from './services/academic-organization.service';
import { AcademicOutboxProcessor } from './services/academic-outbox.processor';
import { AcademicScheduleQueryService } from './services/academic-schedule-query.service';
import { AcademicSessionAttendanceService } from './services/academic-session-attendance.service';
import { AcademicSessionCommandService } from './services/academic-session-command.service';
import { AcademicSessionLifecycleService } from './services/academic-session-lifecycle.service';
import { AcademicTransferService } from './services/academic-transfer.service';
import { AcademicCalendarService } from './services/academic-calendar.service';
import { AcademicClassCommandService } from './services/academic-class-command.service';
import { AcademicMembershipMigrationService } from './services/academic-membership-migration.service';

@Module({
  imports: [FamilyAccessModule, CommunicationsModule],
  controllers: [AcademicOrganizationController, AcademicCalendarController],
  providers: [
    AcademicCommandSupportService,
    AcademicConflictEngineService,
    AcademicScheduleQueryService,
    AcademicOrganizationService,
    AcademicLifecycleService,
    AcademicBulkMembershipService,
    AcademicTransferService,
    AcademicSessionCommandService,
    AcademicSessionAttendanceService,
    AcademicSessionLifecycleService,
    AcademicOutboxProcessor,
    AcademicCalendarService,
    AcademicClassCommandService,
    AcademicMembershipMigrationService,
  ],
  exports: [
    AcademicOrganizationService,
    AcademicLifecycleService,
    AcademicBulkMembershipService,
    AcademicTransferService,
    AcademicScheduleQueryService,
    AcademicSessionCommandService,
    AcademicSessionLifecycleService,
    AcademicMembershipMigrationService,
  ],
})
export class AcademicOrganizationModule {}
