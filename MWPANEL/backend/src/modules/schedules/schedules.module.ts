import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SchedulesService } from './schedules.service';
import { SchedulesController } from './schedules.controller';
import { Classroom } from '../students/entities/classroom.entity';
import { TimeSlot } from '../students/entities/time-slot.entity';
import { ScheduleSession } from '../students/entities/schedule-session.entity';
import { AcademicCalendar } from '../students/entities/academic-calendar.entity';
import { EducationalLevel } from '../students/entities/educational-level.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { Student } from '../students/entities/student.entity';
import { FamilyAccessModule } from '../../common/family-access/family-access.module';
import { TeacherAccessModule } from '../../common/teacher-access/teacher-access.module';
import { AcademicOrganizationModule } from '../academic-organization/academic-organization.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Classroom,
      TimeSlot,
      ScheduleSession,
      AcademicCalendar,
      EducationalLevel,
      SubjectAssignment,
      AcademicYear,
      Student,
    ]),
    FamilyAccessModule,
    TeacherAccessModule,
    AcademicOrganizationModule,
  ],
  controllers: [SchedulesController],
  providers: [SchedulesService],
  exports: [SchedulesService],
})
export class SchedulesModule {}
