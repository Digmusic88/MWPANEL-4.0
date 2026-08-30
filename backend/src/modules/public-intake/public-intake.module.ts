import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PublicIntakeController } from './public-intake.controller';
import { PublicIntakeService } from './public-intake.service';
import { IntakeNotificationsController } from './intake-notifications.controller';
import { StaffRole } from '../../common/staff-role.entity';

@Module({
  imports: [JwtModule.register({}), TypeOrmModule.forFeature([StaffRole])],
  controllers: [PublicIntakeController, IntakeNotificationsController],
  providers: [PublicIntakeService],
})
export class PublicIntakeModule {}
