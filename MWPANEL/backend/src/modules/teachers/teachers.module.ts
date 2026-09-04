import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';
import { TeacherTodoController } from './controllers/teacher-todo.controller';
import { TeacherNotificationsController } from './controllers/teacher-notifications.controller';
import { TeacherTodoService } from './services/teacher-todo.service';
import { TeacherTodoNotificationsService } from './services/teacher-todo-notifications.service';
import { EmployeeNumberService } from './services/employee-number.service';
import { TeacherSettingsService } from './services/teacher-settings.service';
import { SecretariaTeacherReplicationController } from './controllers/secretaria-teacher-replication.controller';
import { SecretariaTeacherReplicationService } from './services/secretaria-teacher-replication.service';
import { UsersModule } from '../users/users.module';
import { TasksModule } from '../tasks/tasks.module';
import { CommunicationsModule } from '../communications/communications.module';
import { Teacher } from './entities/teacher.entity';
import { TeacherSettings } from './entities/teacher-settings.entity';
import { User } from '../users/entities/user.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { Task } from '../tasks/entities/task.entity';
import { TaskSubmission } from '../tasks/entities/task-submission.entity';
import { AttendanceRequest } from '../attendance/entities/attendance-request.entity';
import { MeetingBooking } from '../meetings/entities/meeting-booking.entity';
import { Notification } from '../communications/entities/notification.entity';
import { AcademicYearsModule } from '../academic-years/academic-years.module';
import { TeacherAccessModule } from '../../common/teacher-access/teacher-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Teacher,
      TeacherSettings,
      User,
      UserProfile,
      SubjectAssignment,
      Task,
      TaskSubmission,
      AttendanceRequest,
      MeetingBooking,
      Notification,
    ]),
    UsersModule,
    forwardRef(() => TasksModule),
    forwardRef(() => CommunicationsModule),
    AcademicYearsModule,
    TeacherAccessModule,
  ],
  controllers: [
    SecretariaTeacherReplicationController,
    TeacherTodoController,
    TeacherNotificationsController,
    TeachersController,
  ],
  providers: [
    TeachersService,
    TeacherTodoService,
    TeacherTodoNotificationsService,
    EmployeeNumberService,
    TeacherSettingsService,
    SecretariaTeacherReplicationService,
  ],
  exports: [TeachersService, TeacherTodoService],
})
export class TeachersModule {}
