import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { SubjectNotebookController } from './controllers/subject-notebook.controller';

@Module({
  imports: [TypeOrmModule.forFeature([SubjectAssignment])],
  controllers: [SubjectNotebookController],
})
export class SubjectNotebookModule {}
