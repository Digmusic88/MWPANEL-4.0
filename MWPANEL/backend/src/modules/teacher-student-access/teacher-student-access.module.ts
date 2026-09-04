import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TeacherStudentAccess } from './entities/teacher-student-access.entity';
import { TeacherStudentAccessService } from './teacher-student-access.service';
import { TeacherStudentAccessController } from './teacher-student-access.controller';

@Module({
  imports: [TypeOrmModule.forFeature([TeacherStudentAccess])],
  controllers: [TeacherStudentAccessController],
  providers: [TeacherStudentAccessService],
  exports: [TeacherStudentAccessService],
})
export class TeacherStudentAccessModule {}
