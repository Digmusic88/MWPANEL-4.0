import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SettingsController } from './settings.controller';
import { LocalBackupController } from './local-backup.controller';
import { PdfManagerController } from './controllers/pdf-manager.controller';
import { ManualController } from './controllers/manual.controller';
import { TimeMachineController } from './controllers/time-machine.controller';
import { TimezoneController } from './controllers/timezone.controller';
import { SettingsService } from './settings.service';
import { ClosureService } from './closure/closure.service';
import { PdfManagerService } from './services/pdf-manager.service';
import { TimeMachineBackupService } from './services/time-machine-backup.service';
import { TimezoneService } from './services/timezone.service';
import { RestoreProgressGateway } from './gateways/restore-progress.gateway';
import { BackupConfigService } from './services/backup-config.service';
import { BackupSchedulerService } from './services/backup-scheduler.service';
import { LocalBackupService } from './services/local-backup.service';
import { SystemSetting } from './entities/system-setting.entity';
import { BackupRecord } from './entities/backup-record.entity';
import { BackupConfig } from './entities/backup-config.entity';
import { TimezoneSetting } from './entities/timezone-setting.entity';
import { User } from '../users/entities/user.entity';
import { Activity } from '../activities/entities/activity.entity';
import { Message } from '../communications/entities/message.entity';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('app.jwt.secret'),
      }),
    }),
    TypeOrmModule.forFeature([SystemSetting, BackupRecord, BackupConfig, TimezoneSetting, User, Activity, Message]),
  ],
  controllers: [LocalBackupController, SettingsController, PdfManagerController, ManualController, TimeMachineController, TimezoneController],
  providers: [
    SettingsService,
    ClosureService,
    BackupConfigService,
    LocalBackupService,
    BackupSchedulerService,
    PdfManagerService, 
    TimeMachineBackupService,
    TimezoneService,
    RestoreProgressGateway
  ],
  exports: [SettingsService, ClosureService, BackupConfigService, PdfManagerService, TimezoneService],
})
export class SettingsModule {}
