import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { TeachersController } from './teachers.controller';
import { TeacherReplicationController } from './teacher-replication.controller';
import { TeacherReplicationProxyService } from './teacher-replication.service';
import { StaffRole } from '../../common/staff-role.entity';

@Module({
  imports: [JwtModule.register({}), TypeOrmModule.forFeature([StaffRole])],
  controllers: [TeacherReplicationController, TeachersController],
  providers: [TeacherReplicationProxyService],
})
export class TeachersModule {}
