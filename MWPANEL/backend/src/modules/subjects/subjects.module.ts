import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubjectsService } from './subjects.service';
import { SubjectsController } from './subjects.controller';
import { Subject } from '../students/entities/subject.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { StudentSubjectAssignment } from '../students/entities/student-subject-assignment.entity';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { Course } from '../students/entities/course.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { GradebookStructureModule } from '../gradebook-structure/gradebook-structure.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { TeacherAccessModule } from '../../common/teacher-access/teacher-access.module';
import { FamilyAccessModule } from '../../common/family-access/family-access.module';
import { CommunicationsModule } from '../communications/communications.module';
// import { EducationalResourcesModule } from '../educational-resources/educational-resources.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Subject,
      SubjectAssignment,
      StudentSubjectAssignment,
      Student,
      Teacher,
      ClassGroup,
      Course,
      AcademicYear,
    ]),
    GradebookStructureModule,
    SchedulesModule,
    TeacherAccessModule,
    FamilyAccessModule,
    CommunicationsModule,
    // EducationalResourcesModule,
  ],
  controllers: [SubjectsController],
  providers: [SubjectsService],
  exports: [SubjectsService],
})
export class SubjectsModule {}
