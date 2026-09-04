import { BadRequestException, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { 
  LessonWorkspace, 
  LessonFolder, 
  LessonResource, 
  LessonResourceShare,
  LessonResourceAccessLog 
} from './entities';
import { LessonQuizAttempt, LessonQuizQuestion, LessonResourceQuiz } from './entities';
import { LessonsController } from './controllers/lessons.controller';
import { LessonQuizzesController } from './controllers/lesson-quizzes.controller';
import { LessonsService } from './services/lessons.service';
import { LessonQuizzesService } from './services/lesson-quizzes.service';
import { TsxSecurityService } from './services/tsx-security.service';
import { GoogleDriveService } from '../educational-resources/services/google-drive.service';
import { LessonsGoogleDriveService } from './services/lessons-google-drive.service';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { User } from '../users/entities/user.entity';
import { Student } from '../students/entities/student.entity';
import { FamilyStudent } from '../users/entities/family.entity';
import { LESSON_ALLOWED_MIME_TYPES } from './lesson-file-types';
import { LessonMediaTokenService } from './services/lesson-media-token.service';
import { Task } from '../tasks/entities/task.entity';
import { TaskSubmission } from '../tasks/entities/task-submission.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LessonWorkspace,
      LessonFolder,
      LessonResource,
      LessonResourceShare,
      LessonResourceAccessLog,
      SubjectAssignment,
      User,
      Student,
      FamilyStudent,
      LessonResourceQuiz,
      LessonQuizQuestion,
      LessonQuizAttempt,
      Task,
      TaskSubmission,
    ]),
    MulterModule.register({
      dest: './uploads/lessons',
      limits: {
        fileSize: 100 * 1024 * 1024, // 100MB
        files: 1
      },
      fileFilter: (req, file, callback) => {
        if (LESSON_ALLOWED_MIME_TYPES.has(file.mimetype)) {
          callback(null, true);
        } else {
          callback(new BadRequestException('El formato del archivo no está permitido'), false);
        }
      }
    })
  ],
  controllers: [LessonsController, LessonQuizzesController],
  providers: [
    LessonsService,
    TsxSecurityService,
    GoogleDriveService,
    LessonsGoogleDriveService,
    LessonMediaTokenService,
    LessonQuizzesService,
  ],
  exports: [
    LessonsService,
    TsxSecurityService
  ]
})
export class LessonsModule {}
