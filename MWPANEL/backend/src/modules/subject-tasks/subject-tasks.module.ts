import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubjectTaskRecord } from './entities/subject-task-record.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { Student } from '../students/entities/student.entity';
import { FamilyStudent } from '../users/entities/family.entity';
import { Notification } from '../communications/entities/notification.entity';
import { SubjectTasksService } from './services/subject-tasks.service';
import { SubjectTasksController } from './controllers/subject-tasks.controller';
import { SubjectTasksFamilyController } from './controllers/subject-tasks-family.controller';
import { CommunicationsModule } from '../communications/communications.module';
import { FamilyAccessModule } from '../../common/family-access/family-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([SubjectTaskRecord, SubjectAssignment, Student, FamilyStudent, Notification]),
    CommunicationsModule,
    FamilyAccessModule,
  ],
  controllers: [SubjectTasksController, SubjectTasksFamilyController],
  providers: [SubjectTasksService],
})
export class SubjectTasksModule {}
