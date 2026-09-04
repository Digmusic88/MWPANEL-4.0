import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { User, UserRole } from '../../users/entities/user.entity';
import { SaveLessonQuizDto, StartLessonQuizDto, SubmitLessonQuizDto } from '../dto/lesson-quiz.dto';
import { LessonQuizzesService } from '../services/lesson-quizzes.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('lessons')
export class LessonQuizzesController {
  constructor(private readonly quizzes: LessonQuizzesService) {}

  @Get('resources/:resourceId/quizzes')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  list(@Param('resourceId') resourceId: string, @Query('taskId') taskId: string | undefined, @CurrentUser() user: User) {
    return this.quizzes.listForResource(resourceId, user.id, user.role, taskId);
  }

  @Post('resources/:resourceId/quizzes')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  create(@Param('resourceId') resourceId: string, @Body() dto: SaveLessonQuizDto, @CurrentUser() user: User) {
    return this.quizzes.create(resourceId, dto, user.id, user.role);
  }

  @Put('quizzes/:id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  update(@Param('id') id: string, @Body() dto: SaveLessonQuizDto, @CurrentUser() user: User) {
    return this.quizzes.update(id, dto, user.id, user.role);
  }

  @Delete('quizzes/:id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @HttpCode(HttpStatus.NO_CONTENT)
  archive(@Param('id') id: string, @CurrentUser() user: User) {
    return this.quizzes.archive(id, user.id, user.role);
  }

  @Post('quizzes/:id/start')
  @Roles(UserRole.STUDENT)
  start(@Param('id') id: string, @Body() dto: StartLessonQuizDto, @CurrentUser() user: User) {
    return this.quizzes.start(id, dto.taskId, user.id, !!dto.mediaStarted);
  }

  @Post('quizzes/:id/submit')
  @Roles(UserRole.STUDENT)
  submit(@Param('id') id: string, @Body() dto: SubmitLessonQuizDto, @CurrentUser() user: User) {
    return this.quizzes.submit(id, dto, user.id);
  }

  @Get('quizzes/:id/results')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  results(@Param('id') id: string, @Query('taskId') taskId: string | undefined, @CurrentUser() user: User) {
    return this.quizzes.results(id, user.id, user.role, taskId);
  }
}
