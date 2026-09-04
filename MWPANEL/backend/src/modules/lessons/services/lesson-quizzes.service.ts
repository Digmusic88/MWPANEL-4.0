import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { UserRole } from '../../users/entities/user.entity';
import { Student } from '../../students/entities/student.entity';
import { Task, TaskStatus, TaskType } from '../../tasks/entities/task.entity';
import { SubmissionStatus, TaskSubmission } from '../../tasks/entities/task-submission.entity';
import { LessonsService } from './lessons.service';
import { LessonResourceQuiz } from '../entities/lesson-resource-quiz.entity';
import { LessonQuizQuestion, LessonQuizQuestionType } from '../entities/lesson-quiz-question.entity';
import { LessonQuizAttempt } from '../entities/lesson-quiz-attempt.entity';
import { SaveLessonQuizDto, SubmitLessonQuizDto } from '../dto/lesson-quiz.dto';

type ScoredQuestion = { questionId: string; correct: boolean; points: number; earned: number };

function normalizeText(value: unknown, ignoreAccents: boolean, caseSensitive: boolean): string {
  let normalized = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (ignoreAccents) normalized = normalized.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!caseSensitive) normalized = normalized.toLocaleLowerCase('es');
  return normalized;
}

function sameSet(left: unknown, right: unknown): boolean {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  return left.length === right.length && [...left].map(String).sort().every((value, index) => value === [...right].map(String).sort()[index]);
}

export function isLessonQuizAnswerCorrect(question: LessonQuizQuestion, answer: unknown): boolean {
  const expected: any = question.correctAnswer;
  switch (question.type) {
    case LessonQuizQuestionType.SINGLE_CHOICE:
    case LessonQuizQuestionType.IMAGE_HOTSPOT:
      return String(answer ?? '') === String(expected ?? '');
    case LessonQuizQuestionType.MULTIPLE_CHOICE:
      return sameSet(answer, expected);
    case LessonQuizQuestionType.TRUE_FALSE:
      return answer === expected;
    case LessonQuizQuestionType.ORDERING:
      return Array.isArray(answer) && Array.isArray(expected)
        && answer.length === expected.length
        && answer.every((value, index) => String(value) === String(expected[index]));
    case LessonQuizQuestionType.MATCHING: {
      if (!answer || !expected || typeof answer !== 'object' || typeof expected !== 'object') return false;
      const expectedEntries = Object.entries(expected);
      return expectedEntries.length === Object.keys(answer as object).length
        && expectedEntries.every(([key, value]) => String((answer as any)[key]) === String(value));
    }
    case LessonQuizQuestionType.FILL_BLANK: {
      const accepted = Array.isArray(expected) ? expected : [expected];
      const actual = normalizeText(answer, question.ignoreAccents, question.caseSensitive);
      return accepted.some((candidate) => normalizeText(candidate, question.ignoreAccents, question.caseSensitive) === actual);
    }
    default:
      return false;
  }
}

@Injectable()
export class LessonQuizzesService {
  constructor(
    @InjectRepository(LessonResourceQuiz) private readonly quizRepo: Repository<LessonResourceQuiz>,
    @InjectRepository(LessonQuizQuestion) private readonly questionRepo: Repository<LessonQuizQuestion>,
    @InjectRepository(LessonQuizAttempt) private readonly attemptRepo: Repository<LessonQuizAttempt>,
    @InjectRepository(Student) private readonly studentRepo: Repository<Student>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly lessonsService: LessonsService,
  ) {}

  private async loadQuiz(id: string, includeAnswers = false): Promise<LessonResourceQuiz> {
    const query = this.quizRepo.createQueryBuilder('quiz')
      .leftJoinAndSelect('quiz.questions', 'question')
      .where('quiz.id = :id', { id })
      .andWhere('quiz.isActive = true')
      .orderBy('question.orderIndex', 'ASC');
    if (includeAnswers) query.addSelect('question.correctAnswer');
    const quiz = await query.getOne();
    if (!quiz) throw new NotFoundException('Cuestionario no encontrado');
    return quiz;
  }

  private validateQuestion(question: SaveLessonQuizDto['questions'][number]): void {
    if (!Object.values(LessonQuizQuestionType).includes(question.type)) {
      throw new BadRequestException('Hay un tipo de pregunta no compatible');
    }
    const options: any = question.options || {};
    const answer: any = question.correctAnswer;
    if ([LessonQuizQuestionType.SINGLE_CHOICE, LessonQuizQuestionType.MULTIPLE_CHOICE, LessonQuizQuestionType.ORDERING].includes(question.type)) {
      if (!Array.isArray(options.items) || options.items.length < 2) throw new BadRequestException('La pregunta necesita al menos dos opciones');
    }
    if (question.type === LessonQuizQuestionType.MATCHING && (!Array.isArray(options.left) || !Array.isArray(options.right))) {
      throw new BadRequestException('La pregunta de relación necesita dos columnas de conceptos');
    }
    if (question.type === LessonQuizQuestionType.IMAGE_HOTSPOT) {
      if (!options.imageUrl || !Array.isArray(options.hotspots) || options.hotspots.length < 1) {
        throw new BadRequestException('La pregunta sobre imagen necesita una imagen y al menos una zona seleccionable');
      }
    }
    if (answer === undefined || answer === null || answer === '') throw new BadRequestException('Todas las preguntas necesitan una respuesta correcta');
  }

  private present(quiz: LessonResourceQuiz, includeAnswers: boolean): any {
    return {
      id: quiz.id,
      lessonResourceId: quiz.lessonResourceId,
      title: quiz.title,
      instructions: quiz.instructions,
      createdAt: quiz.createdAt,
      updatedAt: quiz.updatedAt,
      questions: (quiz.questions || []).map((question) => ({
        id: question.id,
        type: question.type,
        prompt: question.prompt,
        options: question.options,
        explanation: includeAnswers ? question.explanation : undefined,
        points: Number(question.points),
        ignoreAccents: question.ignoreAccents,
        caseSensitive: question.caseSensitive,
        ...(includeAnswers ? { correctAnswer: question.correctAnswer } : {}),
      })),
    };
  }

  async listForResource(resourceId: string, userId: string, role: UserRole, taskId?: string): Promise<any[]> {
    await this.lessonsService.getResourceForMedia(resourceId, userId);
    const quizzes = await this.quizRepo.find({ where: { lessonResourceId: resourceId, isActive: true }, order: { createdAt: 'ASC' } });
    const student = role === UserRole.STUDENT
      ? await this.studentRepo.findOne({ where: { user: { id: userId, isActive: true } } })
      : null;
    return Promise.all(quizzes.map(async (item) => {
      let attempt: LessonQuizAttempt | null = null;
      if (student && taskId) {
        await this.assertAssignedTask(taskId, resourceId, student.id);
        attempt = await this.attemptRepo.findOne({ where: { quizId: item.id, taskId, studentId: student.id } });
      }
      const includeAnswers = role === UserRole.ADMIN || role === UserRole.TEACHER || !!attempt?.submittedAt;
      const quiz = await this.loadQuiz(item.id, includeAnswers);
      return {
        ...this.present(quiz, includeAnswers),
        attempt: attempt ? this.presentAttempt(attempt) : null,
        requiresTask: role === UserRole.STUDENT && !taskId,
      };
    }));
  }

  async create(resourceId: string, dto: SaveLessonQuizDto, userId: string, role: UserRole): Promise<any> {
    const resource = await this.lessonsService.getResourceForMedia(resourceId, userId);
    if (resource.createdById !== userId && role !== UserRole.ADMIN) throw new ForbiddenException('No puedes modificar este material');
    if (!dto.questions?.length) throw new BadRequestException('Añade al menos una pregunta');
    dto.questions.forEach((question) => this.validateQuestion(question));
    const quiz = await this.dataSource.transaction(async (manager) => {
      const saved = await manager.getRepository(LessonResourceQuiz).save(manager.getRepository(LessonResourceQuiz).create({
        lessonResourceId: resourceId,
        title: dto.title.trim(),
        instructions: dto.instructions?.trim() || null,
        createdById: userId,
      }));
      await manager.getRepository(LessonQuizQuestion).save(dto.questions.map((question, orderIndex) => manager.getRepository(LessonQuizQuestion).create({
        quizId: saved.id,
        type: question.type,
        prompt: question.prompt.trim(),
        options: question.options,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation?.trim() || null,
        points: question.points,
        orderIndex,
        ignoreAccents: question.ignoreAccents ?? true,
        caseSensitive: question.caseSensitive ?? false,
      })));
      return saved;
    });
    return this.present(await this.loadQuiz(quiz.id, true), true);
  }

  async update(id: string, dto: SaveLessonQuizDto, userId: string, role: UserRole): Promise<any> {
    const existing = await this.loadQuiz(id, true);
    const resource = await this.lessonsService.getResourceForMedia(existing.lessonResourceId, userId);
    if (resource.createdById !== userId && role !== UserRole.ADMIN) throw new ForbiddenException('No puedes modificar este cuestionario');
    const submitted = await this.attemptRepo.count({ where: { quizId: id } as any });
    if (submitted > 0) throw new ConflictException('Este cuestionario ya tiene intentos. Crea una copia para no alterar resultados históricos.');
    if (!dto.questions?.length) throw new BadRequestException('Añade al menos una pregunta');
    dto.questions.forEach((question) => this.validateQuestion(question));
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(LessonResourceQuiz).update(id, { title: dto.title.trim(), instructions: dto.instructions?.trim() || null });
      await manager.getRepository(LessonQuizQuestion).delete({ quizId: id });
      await manager.getRepository(LessonQuizQuestion).save(dto.questions.map((question, orderIndex) => manager.getRepository(LessonQuizQuestion).create({
        quizId: id, type: question.type, prompt: question.prompt.trim(), options: question.options,
        correctAnswer: question.correctAnswer, explanation: question.explanation?.trim() || null,
        points: question.points, orderIndex, ignoreAccents: question.ignoreAccents ?? true,
        caseSensitive: question.caseSensitive ?? false,
      })));
    });
    return this.present(await this.loadQuiz(id, true), true);
  }

  async archive(id: string, userId: string, role: UserRole): Promise<void> {
    const quiz = await this.loadQuiz(id, false);
    const resource = await this.lessonsService.getResourceForMedia(quiz.lessonResourceId, userId);
    if (resource.createdById !== userId && role !== UserRole.ADMIN) throw new ForbiddenException('No puedes retirar este cuestionario');
    await this.quizRepo.update(id, { isActive: false });
  }

  private async getActiveStudent(userId: string): Promise<Student> {
    const student = await this.studentRepo.findOne({ where: { user: { id: userId, isActive: true } } });
    if (!student) throw new ForbiddenException('El alumno no está activo');
    return student;
  }

  private async assertAssignedTask(taskId: string, resourceId: string, studentId: string, manager = this.dataSource.manager): Promise<{ task: Task; submission: TaskSubmission }> {
    const task = await manager.getRepository(Task).findOne({ where: { id: taskId, isActive: true }, relations: ['lessonResources'] });
    if (!task || task.taskType !== TaskType.QUIZ || !task.lessonResources?.some((resource) => resource.id === resourceId)) {
      throw new BadRequestException('Esta tarea no corresponde al cuestionario');
    }
    if (task.status !== TaskStatus.PUBLISHED) throw new BadRequestException('La tarea todavía no está publicada');
    const submission = await manager.getRepository(TaskSubmission).findOne({ where: { taskId, studentId, isActive: true } });
    if (!submission) throw new ForbiddenException('No tienes este cuestionario asignado');
    return { task, submission };
  }

  async start(quizId: string, taskId: string, userId: string, mediaStarted: boolean): Promise<any> {
    const student = await this.getActiveStudent(userId);
    const quiz = await this.loadQuiz(quizId, false);
    await this.assertAssignedTask(taskId, quiz.lessonResourceId, student.id);
    let attempt = await this.attemptRepo.findOne({ where: { quizId, taskId, studentId: student.id } });
    if (attempt?.submittedAt) return this.presentAttempt(attempt);
    if (!attempt) {
      try {
        attempt = await this.attemptRepo.save(this.attemptRepo.create({
          quizId, taskId, studentId: student.id, startedAt: new Date(), mediaStartedAt: mediaStarted ? new Date() : null,
        }));
      } catch (error: any) {
        if (error?.code !== '23505') throw error;
        attempt = await this.attemptRepo.findOne({ where: { quizId, taskId, studentId: student.id } });
      }
    } else if (mediaStarted && !attempt.mediaStartedAt) {
      attempt.mediaStartedAt = new Date();
      attempt = await this.attemptRepo.save(attempt);
    }
    return this.presentAttempt(attempt!);
  }

  private telemetryFlags(duration: number, telemetry: SubmitLessonQuizDto['telemetry']): string[] {
    const flags: string[] = [];
    const mediaDuration = Math.max(0, telemetry?.mediaDurationSeconds || 0);
    const watched = Math.max(0, telemetry?.mediaWatchedSeconds || 0);
    if (duration < 20) flags.push('TIEMPO_TOTAL_MUY_BAJO');
    if (mediaDuration > 30 && watched < mediaDuration * 0.5) flags.push('REPRODUCCION_INCOMPLETA');
    if (mediaDuration > 0 && (telemetry?.seekForwardSeconds || 0) > mediaDuration * 0.25) flags.push('SALTOS_ADELANTE_RELEVANTES');
    if ((telemetry?.maxPlaybackRate || 1) > 2) flags.push('VELOCIDAD_DE_REPRODUCCION_ALTA');
    if ((telemetry?.focusLossCount || 0) >= 5) flags.push('CAMBIOS_DE_VENTANA_FRECUENTES');
    return flags;
  }

  async submit(quizId: string, dto: SubmitLessonQuizDto, userId: string): Promise<any> {
    const student = await this.getActiveStudent(userId);
    return this.dataSource.transaction(async (manager) => {
      const quizQuery = manager.getRepository(LessonResourceQuiz).createQueryBuilder('quiz')
        .leftJoinAndSelect('quiz.questions', 'question')
        .addSelect('question.correctAnswer')
        .where('quiz.id = :quizId', { quizId })
        .andWhere('quiz.isActive = true')
        .orderBy('question.orderIndex', 'ASC');
      const quiz = await quizQuery.getOne();
      if (!quiz) throw new NotFoundException('Cuestionario no encontrado');
      const { task, submission } = await this.assertAssignedTask(dto.taskId, quiz.lessonResourceId, student.id, manager);
      const attempt = await manager.getRepository(LessonQuizAttempt).createQueryBuilder('attempt')
        .setLock('pessimistic_write')
        .where('attempt.quizId = :quizId AND attempt.taskId = :taskId AND attempt.studentId = :studentId', { quizId, taskId: dto.taskId, studentId: student.id })
        .getOne();
      if (!attempt) throw new BadRequestException('Pulsa «Comenzar» antes de enviar el cuestionario');
      if (attempt.submittedAt || submission.firstSubmittedAt) throw new ConflictException('Este cuestionario ya fue enviado y no se puede modificar');

      const breakdown: ScoredQuestion[] = quiz.questions.map((question) => {
        const correct = isLessonQuizAnswerCorrect(question, dto.answers[question.id]);
        const points = Number(question.points);
        return { questionId: question.id, correct, points, earned: correct ? points : 0 };
      });
      const score = breakdown.reduce((sum, item) => sum + item.earned, 0);
      const maxScore = breakdown.reduce((sum, item) => sum + item.points, 0);
      const percentage = maxScore > 0 ? Math.round((score / maxScore) * 10000) / 100 : 0;
      const now = new Date();
      const start = attempt.mediaStartedAt || attempt.startedAt;
      const durationSeconds = Math.max(1, Math.round((now.getTime() - start.getTime()) / 1000));
      const flags = this.telemetryFlags(durationSeconds, dto.telemetry);
      Object.assign(attempt, {
        answers: dto.answers,
        submittedAt: now,
        score,
        maxScore,
        percentage,
        durationSeconds,
        mediaWatchedSeconds: dto.telemetry?.mediaWatchedSeconds || 0,
        mediaDurationSeconds: dto.telemetry?.mediaDurationSeconds || null,
        pauseCount: dto.telemetry?.pauseCount || 0,
        seekForwardSeconds: dto.telemetry?.seekForwardSeconds || 0,
        focusLossCount: dto.telemetry?.focusLossCount || 0,
        maxPlaybackRate: dto.telemetry?.maxPlaybackRate || 1,
        anomalyFlags: flags,
      });
      await manager.getRepository(LessonQuizAttempt).save(attempt);
      const taskMax = Number(task.maxPoints) > 0 ? Number(task.maxPoints) : 100;
      const grade = Math.round((percentage / 100) * taskMax * 100) / 100;
      await manager.getRepository(TaskSubmission).update(submission.id, {
        content: JSON.stringify({ quizId, answers: dto.answers, breakdown }),
        status: SubmissionStatus.GRADED,
        submittedAt: now,
        firstSubmittedAt: now,
        gradedAt: now,
        grade,
        finalGrade: grade,
        isGraded: true,
        isLate: now > task.dueDate,
        attemptNumber: 1,
        needsRevision: false,
        teacherFeedback: 'Corrección automática del cuestionario',
      });
      return {
        quiz: this.present(quiz, true),
        attempt: this.presentAttempt(attempt),
        breakdown,
      };
    });
  }

  async results(quizId: string, userId: string, role: UserRole, taskId?: string): Promise<any> {
    const quiz = await this.loadQuiz(quizId, true);
    const resource = await this.lessonsService.getResourceForMedia(quiz.lessonResourceId, userId);
    if (role !== UserRole.ADMIN && resource.createdById !== userId) throw new ForbiddenException('No puedes consultar estos resultados');
    const attempts = await this.attemptRepo.find({
      where: { quizId, ...(taskId ? { taskId } : {}) },
      relations: ['student', 'student.user', 'student.user.profile'],
      order: { submittedAt: 'DESC' },
    });
    return {
      quiz: this.present(quiz, true),
      attempts: attempts.map((attempt) => ({
        ...this.presentAttempt(attempt),
        student: {
          id: attempt.studentId,
          name: [attempt.student?.user?.profile?.firstName, attempt.student?.user?.profile?.lastName].filter(Boolean).join(' ') || 'Alumno',
        },
      })),
      notice: 'Los indicadores describen señales técnicas y no demuestran por sí solos una conducta deshonesta.',
    };
  }

  private presentAttempt(attempt: LessonQuizAttempt): any {
    return {
      id: attempt.id,
      startedAt: attempt.startedAt,
      mediaStartedAt: attempt.mediaStartedAt,
      submittedAt: attempt.submittedAt,
      score: attempt.score == null ? null : Number(attempt.score),
      maxScore: attempt.maxScore == null ? null : Number(attempt.maxScore),
      percentage: attempt.percentage == null ? null : Number(attempt.percentage),
      durationSeconds: attempt.durationSeconds,
      mediaWatchedSeconds: attempt.mediaWatchedSeconds,
      mediaDurationSeconds: attempt.mediaDurationSeconds,
      pauseCount: attempt.pauseCount,
      seekForwardSeconds: attempt.seekForwardSeconds,
      focusLossCount: attempt.focusLossCount,
      maxPlaybackRate: Number(attempt.maxPlaybackRate || 1),
      anomalyFlags: attempt.anomalyFlags || [],
      locked: !!attempt.submittedAt,
    };
  }
}
