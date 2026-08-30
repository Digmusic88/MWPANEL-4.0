import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GradebookTab } from './entities/gradebook-tab.entity';
import { GradebookCategory } from './entities/gradebook-category.entity';
import { Activity } from '../activities/entities/activity.entity';
import { Task } from '../tasks/entities/task.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { GradebookStructureService } from './services/gradebook-structure.service';
import { GradebookStructureBackfillService } from './services/gradebook-structure-backfill.service';
import { GradebookStructureController } from './controllers/gradebook-structure.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([GradebookTab, GradebookCategory, Activity, Task, SubjectAssignment]),
  ],
  controllers: [GradebookStructureController],
  providers: [GradebookStructureService, GradebookStructureBackfillService],
  exports: [GradebookStructureService, GradebookStructureBackfillService],
})
export class GradebookStructureModule {}
