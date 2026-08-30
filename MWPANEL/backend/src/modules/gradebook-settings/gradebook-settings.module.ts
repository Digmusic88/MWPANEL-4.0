import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GradebookColumnSettings } from './entities/gradebook-column-settings.entity';
import { TeacherValueTemplate } from './entities/teacher-value-template.entity';
import { GradebookColumnSettingsService } from './services/gradebook-column-settings.service';
import { TeacherValueTemplateService } from './services/teacher-value-template.service';
import { GradebookColumnSettingsController } from './controllers/gradebook-column-settings.controller';
import { TeacherValueTemplateController } from './controllers/teacher-value-template.controller';

@Module({
  imports: [TypeOrmModule.forFeature([GradebookColumnSettings, TeacherValueTemplate])],
  controllers: [GradebookColumnSettingsController, TeacherValueTemplateController],
  providers: [GradebookColumnSettingsService, TeacherValueTemplateService],
  exports: [GradebookColumnSettingsService, TeacherValueTemplateService],
})
export class GradebookSettingsModule {}
