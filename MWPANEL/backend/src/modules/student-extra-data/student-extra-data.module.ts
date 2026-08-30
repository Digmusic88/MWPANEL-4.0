import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomFieldDefinition } from './entities/custom-field-definition.entity';
import { StudentCustomFieldValue } from './entities/student-custom-field-value.entity';
import { StudentNeedGroup } from './entities/student-need-group.entity';
import { StudentNeedGroupMember } from './entities/student-need-group-member.entity';
import { Student } from '../students/entities/student.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { CustomFieldDefinitionService } from './services/custom-field-definition.service';
import { StudentCustomFieldValueService } from './services/student-custom-field-value.service';
import { StudentNeedGroupService } from './services/student-need-group.service';
import { CustomFieldDefinitionController } from './controllers/custom-field-definition.controller';
import { StudentCustomFieldValueController } from './controllers/student-custom-field-value.controller';
import { StudentNeedGroupController } from './controllers/student-need-group.controller';
import { TeacherAccessModule } from '../../common/teacher-access/teacher-access.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CustomFieldDefinition,
      StudentCustomFieldValue,
      StudentNeedGroup,
      StudentNeedGroupMember,
      Student,
      ClassGroup,
      AcademicYear,
    ]),
    // No importamos StudentsModule completo para evitar dependencias circulares (patrón dua)
    TeacherAccessModule,
  ],
  controllers: [
    CustomFieldDefinitionController,
    StudentCustomFieldValueController,
    StudentNeedGroupController,
  ],
  providers: [
    CustomFieldDefinitionService,
    StudentCustomFieldValueService,
    StudentNeedGroupService,
  ],
  exports: [CustomFieldDefinitionService, StudentCustomFieldValueService, StudentNeedGroupService],
})
export class StudentExtraDataModule {}
