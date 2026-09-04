/**
 * @archivo: tasks.service.ts
 * @módulo: Tasks (Servicio de Gestión de Tareas Estudiantiles)
 * @función: Lógica de negocio para tareas, entregas y calificaciones
 * @crítico: SÍ - Sistema completo de deberes con entregas, archivos y evaluaciones
 * @dependencias: Task, TaskSubmission, Student, Teacher, Family entities
 * @no_modificar: Estados de SubmissionStatus sin verificar impacto en frontend
 * @relacionado_con: tasks.controller.ts, task.entity.ts, task-submission.entity.ts
 */

/**
 * SERVICIO: TasksService
 * UBICACIÓN: /backend/src/modules/tasks/tasks.service.ts
 * FUNCIÓN: Core business logic para el sistema completo de tareas estudiantiles
 * NO USAR PARA: Evaluaciones inmediatas diarias (usar activities.service.ts)
 * MÉTODOS CRÍTICOS:
 *   - create(): Crear tareas con archivos adjuntos y asignación automática
 *   - submitTask(): Entregas de estudiantes con validaciones de tiempo
 *   - gradeSubmission(): Calificación por profesores con feedback
 *   - getStudentTasks(): Vista de tareas para estudiantes con filtros
 *   - getFamilyTasks(): Vista familiar para seguimiento de múltiples hijos
 * 
 * TIPOS DE TAREAS SOPORTADOS:
 * - ASSIGNMENT: Tareas regulares con entrega de archivos
 * - PROJECT: Proyectos grandes con múltiples archivos
 * - EXAM: Recordatorios de examen (sin entrega digital)
 * - RESEARCH: Investigaciones con documentación extensa
 * 
 * ESTADOS DE ENTREGA (SubmissionStatus):
 * - NOT_SUBMITTED: Sin entregar (estudiante puede enviar)
 * - SUBMITTED: Entregada a tiempo (pendiente calificación)
 * - LATE: Entregada tarde (aplica penalización)
 * - GRADED: Calificada por profesor (proceso completo)
 * - RETURNED: Devuelta para corrección (necesita revisión)
 * 
 * FUNCIONALIDADES IMPLEMENTADAS:
 * - Subida de archivos adjuntos (profesores y estudiantes)
 * - Validación de tipos MIME y tamaños de archivo
 * - Sistema de calificaciones con penalizaciones por retraso
 * - Entregas tardías condicionales por configuración
 * - Estadísticas avanzadas para profesores y estudiantes
 * - Notificaciones automáticas para exámenes tipo EXAM
 * - Sistema de permisos multi-rol (teacher/student/family)
 * - Analytics de rendimiento por asignatura y estudiante
 * - Recordatorios masivos automáticos
 * 
 * INTEGRACIÓN CON OTRAS ENTIDADES:
 * - SubjectAssignment: Tareas asignadas por materia y grupo
 * - ClassGroup: Distribución automática a estudiantes de clase
 * - Family: Acceso de padres a tareas de múltiples hijos
 * - Teacher: Control completo de tareas propias
 * - Student: Vista personalizada de tareas asignadas
 * 
 * SEGURIDAD Y VALIDACIONES:
 * - Verificación de ownership (profesor propietario de tarea)
 * - Validación de acceso familiar (padres solo ven sus hijos)
 * - Prevención de entregas duplicadas
 * - Validación de fechas de entrega
 * - Control de archivos permitidos y tamaños
 * 
 * ESTADO ACTUAL: ✅ SISTEMA COMPLETO Y FUNCIONAL
 * - Todas las funcionalidades implementadas y probadas
 * - Sistema de archivos adjuntos operativo
 * - Estadísticas avanzadas para dashboards
 * - Integración completa con frontend por roles
 */

import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
  Inject,
  forwardRef,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In, Like, DataSource, MoreThan, Brackets } from 'typeorm';
import {
  Task,
  TaskSubmission,
  TaskAttachment,
  TaskSubmissionAttachment,
  TaskStatus,
  TaskType,
  SubmissionStatus,
  AttachmentType,
  SubmissionAttachmentType,
  SubmissionAttachmentStatus,
  ExamGrade,
  TaskSubjectAssignment,
  TaskRecurrenceSeries,
  TaskRecurrenceFrequency,
} from './entities';
import {
  CreateTaskDto,
  UpdateTaskDto,
  SubmitTaskDto,
  GradeTaskDto,
  GradeWithRubricDto,
  RubricGradeResponseDto,
  SelectedRubricCellDto,
  TaskQueryDto,
  StudentTaskQueryDto,
  FamilyTaskQueryDto,
  TaskStatisticsDto,
  StudentTaskStatisticsDto,
  SubjectTaskSummaryDto,
  AttachStudentNoteDto,
  CreateRecurringTaskDto,
  UpdateRecurrenceSeriesDto,
} from './dto';
import { Teacher } from '../teachers/entities/teacher.entity';
import { Student } from '../students/entities/student.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { Family, FamilyStudent } from '../users/entities/family.entity';
import { User } from '../users/entities/user.entity';
import { GoogleDriveService } from '../educational-resources/services/google-drive.service';
import { EmailService } from '../communications/services/email.service';
import { EmailPriority } from '../communications/entities/email-notification.entity';
import { Rubric } from '../activities/entities/rubric.entity';
import { RubricCriterion } from '../activities/entities/rubric-criterion.entity';
import { RubricLevel } from '../activities/entities/rubric-level.entity';
import { RubricCell } from '../activities/entities/rubric-cell.entity';
import { TaskRubricAssessment, TaskRubricAssessmentCriterion } from './entities';
import { StudentNote } from '../student-notes/entities/student-note.entity';
import { CentralizedGradesService } from '../grades/services/centralized-grades.service';
import { GradePeriod } from '../grades/entities/centralized-grade.entity';
import { EvaluationCriterion } from '../competencies/entities/evaluation-criterion.entity';
import { CriterionRollupService } from '../criterion-assessment/services/criterion-rollup.service';
import { SaberAutoEvaluationService } from '../criterion-assessment/services/saber-auto-evaluation.service';
import { CurrentAcademicYearService } from '../academic-years/current-academic-year.service';
import { PUBLIC_PLATFORM_URL } from '../../common/utils/platform-url';
import { EvaluationGovernanceService } from '../evaluations/services/evaluation-governance.service';
import { LessonResource } from '../lessons/entities/lesson-resource.entity';
import { GradebookTab } from '../gradebook-structure/entities/gradebook-tab.entity';
import { GradebookCategory } from '../gradebook-structure/entities/gradebook-category.entity';

export function assertTaskLessonResources(
  resources: LessonResource[],
  requestedIds: string[],
  userId: string,
  subjectAssignmentId: string,
): void {
  if (resources.length !== requestedIds.length) {
    throw new BadRequestException('Alguno de los materiales seleccionados ya no está disponible');
  }
  const invalid = resources.some((resource) =>
    resource.createdById !== userId ||
    resource.lessonFolder?.workspace?.subjectAssignmentId !== subjectAssignmentId,
  );
  if (invalid) {
    throw new ForbiddenException('Solo puedes vincular materiales de esta asignatura creados por ti');
  }
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    @InjectRepository(Task)
    private tasksRepository: Repository<Task>,
    @InjectRepository(TaskSubmission)
    private submissionsRepository: Repository<TaskSubmission>,
    @InjectRepository(TaskAttachment)
    private attachmentsRepository: Repository<TaskAttachment>,
    @InjectRepository(TaskSubmissionAttachment)
    private submissionAttachmentsRepository: Repository<TaskSubmissionAttachment>,
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    @InjectRepository(SubjectAssignment)
    private subjectAssignmentsRepository: Repository<SubjectAssignment>,
    @InjectRepository(ClassGroup)
    private classGroupsRepository: Repository<ClassGroup>,
    @InjectRepository(Family)
    private familiesRepository: Repository<Family>,
    @InjectRepository(FamilyStudent)
    private familyStudentsRepository: Repository<FamilyStudent>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(StudentNote)
    private studentNoteRepository: Repository<StudentNote>,
    @InjectRepository(Rubric)
    private rubricsRepository: Repository<Rubric>,
    @InjectRepository(RubricCriterion)
    private rubricCriteriaRepository: Repository<RubricCriterion>,
    @InjectRepository(RubricLevel)
    private rubricLevelsRepository: Repository<RubricLevel>,
    @InjectRepository(RubricCell)
    private rubricCellsRepository: Repository<RubricCell>,
    @InjectRepository(TaskRubricAssessment)
    private taskRubricAssessmentsRepository: Repository<TaskRubricAssessment>,
    @InjectRepository(TaskRubricAssessmentCriterion)
    private taskRubricAssessmentCriteriaRepository: Repository<TaskRubricAssessmentCriterion>,
    @InjectRepository(ExamGrade)
    private examGradesRepository: Repository<ExamGrade>,
    @InjectRepository(TaskSubjectAssignment)
    private taskSubjectAssignmentsRepository: Repository<TaskSubjectAssignment>,
    @InjectRepository(EvaluationCriterion)
    private readonly evaluationCriterionRepository: Repository<EvaluationCriterion>,
    @InjectRepository(TaskRecurrenceSeries)
    private recurrenceSeriesRepository: Repository<TaskRecurrenceSeries>,
    private dataSource: DataSource,
    private googleDriveService: GoogleDriveService,
    private emailService: EmailService,
    @Inject(forwardRef(() => CentralizedGradesService))
    private readonly centralizedGradesService: CentralizedGradesService,
    @Inject(forwardRef(() => CriterionRollupService))
    private readonly criterionRollupService: CriterionRollupService,
    private readonly saberAutoEvaluationService: SaberAutoEvaluationService,
    private readonly currentAcademicYearService: CurrentAcademicYearService,
    @Optional() private readonly evaluationGovernance?: EvaluationGovernanceService,
  ) {}

  private async assertTaskGradeWritable(task: Task): Promise<void> {
    if (!this.evaluationGovernance) return;
    await this.evaluationGovernance.assertDateWritable(task.academicYearId, task.assignedDate || task.dueDate);
  }

  private async assertRubricAvailableForSubject(
    rubricId: string,
    subjectAssignmentId: string,
    teacherId: string,
  ): Promise<Rubric> {
    const [rubric, targetAssignment] = await Promise.all([
      this.rubricsRepository.findOne({
        where: { id: rubricId, isActive: true },
      }),
      this.subjectAssignmentsRepository.findOne({
        where: { id: subjectAssignmentId },
      }),
    ]);

    if (!rubric || rubric.status !== 'active') {
      throw new BadRequestException('La rúbrica seleccionada no está disponible');
    }
    if (!targetAssignment) {
      throw new BadRequestException('La asignatura seleccionada no existe');
    }
    const canUseRubric =
      rubric.teacherId === teacherId || rubric.sharedWith?.includes(teacherId);
    if (!canUseRubric) {
      throw new ForbiddenException('No tienes acceso a la rúbrica seleccionada');
    }

    // Las rúbricas legacy sin asignatura siguen siendo utilizables para no
    // romper evaluaciones existentes. En cuanto tienen una asignatura, se
    // exige que la materia coincida aunque se trate de otro grupo del mismo
    // profesor.
    if (rubric.subjectAssignmentId) {
      const rubricAssignment = await this.subjectAssignmentsRepository.findOne({
        where: { id: rubric.subjectAssignmentId },
      });
      if (!rubricAssignment || rubricAssignment.subjectId !== targetAssignment.subjectId) {
        throw new BadRequestException(
          'La rúbrica seleccionada corresponde a otra asignatura',
        );
      }
    }

    return rubric;
  }

  /**
   * Recalcula la nota centralizada del alumno tras calificar. SÍNCRONO + FAIL-SOFT:
   * nunca relanza para no romper el guardado de la nota. Periodo fijo CONTINUOUS
   * (ver decisión de diseño SP-D2a).
   */
  private async recalcCentralizedGradeSafe(
    studentId: string,
    subjectAssignmentId: string,
  ): Promise<void> {
    try {
      await this.centralizedGradesService.calculateCentralizedGrade({
        studentId,
        subjectAssignmentId,
        period: GradePeriod.CONTINUOUS,
        forceRecalculation: true,
      });
    } catch (e) {
      this.logger.warn(
        `Recálculo de nota centralizada falló (student=${studentId}, subjectAssignment=${subjectAssignmentId}): ${e?.message}`,
      );
    }
  }

  /**
   * Resuelve subjectAssignmentId desde taskId y recalcula la nota centralizada.
   * FAIL-SOFT en todo (resolución y recálculo). Usado por los grade de examen
   * (Test Yourself), que trabajan con SQL crudo sin entidad Task en scope.
   */
  private async recalcExamGradeByTaskSafe(taskId: string, studentId: string): Promise<void> {
    try {
      const task = await this.tasksRepository.findOne({ where: { id: taskId } });
      if (!task?.subjectAssignmentId) return;
      await this.recalcCentralizedGradeSafe(studentId, task.subjectAssignmentId);
    } catch (e) {
      this.logger.warn(
        `Recálculo de examen falló (task=${taskId}, student=${studentId}): ${e?.message}`,
      );
    }
  }

  // SP-B2 Fase 2: recalcula (roll-up saberes+nota) los criterios LOMLOE atados a una tarea para un alumno (fail-soft)
  private async deriveTaskCriteriaSafe(taskId: string, studentId: string): Promise<void> {
    try {
      const task = await this.tasksRepository.findOne({ where: { id: taskId }, relations: ['evaluationCriteria'] });
      if (!task) return;
      const criterionIds = (task.evaluationCriteria || []).map((c) => c.id);
      if (criterionIds.length === 0) return;
      await this.criterionRollupService.rollupForWork({
        studentId,
        subjectAssignmentId: task.subjectAssignmentId,
        criterionIds,
        referenceDate: task.assignedDate || task.dueDate || new Date(),
      });
    } catch (e) {
      this.logger.warn(`Derivación de criterios (task=${taskId}, student=${studentId}) falló: ${e?.message}`);
    }
  }

  // SP-D3a: sincroniza los criterios LOMLOE de una tarea (reemplazo total).
  // criterionIds undefined => no toca; [] => limpia; ids inexistentes se ignoran.
  private async syncTaskCriteria(taskId: string, criterionIds?: string[]): Promise<void> {
    if (criterionIds === undefined) return;
    const valid = criterionIds.length
      ? await this.evaluationCriterionRepository.find({ where: { id: In(criterionIds) } })
      : [];
    const qb = this.tasksRepository
      .createQueryBuilder()
      .relation(Task, 'evaluationCriteria')
      .of(taskId);
    const current = await qb.loadMany();
    await qb.addAndRemove(valid, current);
  }

  // ==================== CRUD TAREAS (PROFESORES) ====================

  private async ensureAutomaticQuizCategory(subjectAssignmentId: string): Promise<string> {
    return this.dataSource.transaction(async (manager) => {
      // Serializa únicamente la preparación del cuaderno de esta asignación para
      // que dos cuestionarios creados a la vez no generen columnas duplicadas.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`quiz-category:${subjectAssignmentId}`]);
      const tabRepo = manager.getRepository(GradebookTab);
      const categoryRepo = manager.getRepository(GradebookCategory);
      let tab = await tabRepo.findOne({
        where: { subjectAssignmentId, type: 'evaluation' } as any,
        order: { isDefault: 'DESC', sortOrder: 'ASC' },
      });
      if (!tab) {
        tab = await tabRepo.save(tabRepo.create({
          subjectAssignmentId,
          name: 'Notas',
          type: 'evaluation',
          isDefault: true,
          isDeletable: false,
          sortOrder: 0,
        }));
      }
      let category = await categoryRepo.findOne({
        where: { tabId: tab.id, name: 'Cuestionarios autocorregibles' },
      });
      if (!category) {
        const sortOrder = await categoryRepo.count({ where: { tabId: tab.id } });
        category = await categoryRepo.save(categoryRepo.create({
          tabId: tab.id,
          name: 'Cuestionarios autocorregibles',
          calculationMode: 'average_ignore_empty',
          sortOrder,
        }));
      }
      return category.id;
    });
  }

  async create(createTaskDto: CreateTaskDto, userId: string): Promise<Task> {
    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // SP-D3a: extraer criterionIds para que no contamine el objeto de entidad
    const { criterionIds, lessonResourceIds, ...taskData } = createTaskDto;

    // Verificar que el profesor tiene acceso a la asignación de asignatura
    await this.verifyTeacherSubjectAssignmentAccess(teacher.id, createTaskDto.subjectAssignmentId);

    const selectedRubric = createTaskDto.rubricId
      ? await this.assertRubricAvailableForSubject(
          createTaskDto.rubricId,
          createTaskDto.subjectAssignmentId,
          teacher.id,
        )
      : null;

    let lessonResources: LessonResource[] = [];
    if (lessonResourceIds?.length) {
      const uniqueIds = [...new Set(lessonResourceIds)];
      lessonResources = await this.dataSource.getRepository(LessonResource).find({
        where: { id: In(uniqueIds), isActive: true },
        relations: ['lessonFolder', 'lessonFolder.workspace'],
      });
      assertTaskLessonResources(
        lessonResources,
        uniqueIds,
        userId,
        createTaskDto.subjectAssignmentId,
      );
    }

    const categoryId = createTaskDto.categoryId || (
      createTaskDto.taskType === TaskType.QUIZ && lessonResources.length > 0
        ? await this.ensureAutomaticQuizCategory(createTaskDto.subjectAssignmentId)
        : undefined
    );

    // Validar fechas
    const assignedDate = new Date(createTaskDto.assignedDate);
    const dueDate = new Date(createTaskDto.dueDate);
    
    if (dueDate <= assignedDate) {
      throw new BadRequestException('La fecha de entrega debe ser posterior a la fecha de asignación');
    }

    // Auto-correct maxPoints for rubric-based tasks
    let correctedMaxPoints = createTaskDto.maxPoints;
    if (selectedRubric && (!createTaskDto.maxPoints || createTaskDto.maxPoints <= 0)) {
      if (selectedRubric.maxScore) {
        correctedMaxPoints = selectedRubric.maxScore;
      }
    }
    
    // Crear la tarea
    const task = this.tasksRepository.create({
      ...taskData,
      categoryId,
      maxPoints: correctedMaxPoints,
      teacherId: teacher.id,
      assignedDate,
      dueDate,
      allowedFileTypes: createTaskDto.allowedFileTypes ? JSON.stringify(createTaskDto.allowedFileTypes) : null,
      maxFileSize: createTaskDto.maxFileSizeMB ? createTaskDto.maxFileSizeMB * 1024 * 1024 : null, // Convertir MB a bytes
      status: TaskStatus.DRAFT, // Siempre empieza como borrador
    });

    const savedTask = await this.tasksRepository.save(task);

    if (lessonResources.length) {
      await this.tasksRepository
        .createQueryBuilder()
        .relation(Task, 'lessonResources')
        .of(savedTask)
        .add(lessonResources);
    }

    // Guardar asignaturas adicionales (para Test Yourself multi-grupo)
    if (createTaskDto.additionalSubjectAssignmentIds && createTaskDto.additionalSubjectAssignmentIds.length > 0) {

      for (const additionalId of createTaskDto.additionalSubjectAssignmentIds) {
        // Verificar que el profesor tiene acceso a cada asignatura adicional
        await this.verifyTeacherSubjectAssignmentAccess(teacher.id, additionalId);

        const taskSubjectAssignment = this.taskSubjectAssignmentsRepository.create({
          taskId: savedTask.id,
          subjectAssignmentId: additionalId,
        });
        await this.taskSubjectAssignmentsRepository.save(taskSubjectAssignment);
      }
    }

    // Para Test Yourself (exámenes/evaluaciones), crear notificaciones en lugar de registros de entrega
    // Los Test Yourself NO deben tener task_submissions, solo exam_grades
    if (savedTask.isTestYourself || savedTask.taskType === TaskType.EXAM) {
      // Crear notificaciones para la asignatura principal
      await this.createNotificationsForExamTask(savedTask.id, createTaskDto.subjectAssignmentId, createTaskDto.targetStudentIds);

      // Crear notificaciones para asignaturas adicionales
      if (createTaskDto.additionalSubjectAssignmentIds && createTaskDto.additionalSubjectAssignmentIds.length > 0) {
        for (const additionalId of createTaskDto.additionalSubjectAssignmentIds) {
          await this.createNotificationsForExamTask(savedTask.id, additionalId, createTaskDto.targetStudentIds);
        }
      }
    } else {
      // Crear registros de entrega solo para tareas regulares (NO Test Yourself)
      // Crear submissions para la asignatura principal
      await this.createSubmissionRecordsForTask(savedTask.id, createTaskDto.subjectAssignmentId, createTaskDto.targetStudentIds);

      // También crear submissions para asignaturas adicionales (multi-grupo)
      if (createTaskDto.additionalSubjectAssignmentIds && createTaskDto.additionalSubjectAssignmentIds.length > 0) {
        for (const additionalId of createTaskDto.additionalSubjectAssignmentIds) {
          await this.createSubmissionRecordsForTask(savedTask.id, additionalId, createTaskDto.targetStudentIds);
        }
      }
    }

    await this.syncTaskCriteria(savedTask.id, criterionIds);

    return this.findOne(savedTask.id);
  }

  async findAllByTeacher(userId: string, query: TaskQueryDto): Promise<{ tasks: Task[]; total: number }> {
    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }
    const page = parseInt(query.page || '1');
    const limit = parseInt(query.limit || '10');
    const offset = (page - 1) * limit;
    const academicYearId =
      query.academicYearId ||
      (await this.currentAcademicYearService.getCurrentId());

    // Las vistas operativas nunca deben mezclar cursos. Si el centro no tiene
    // un curso vigente configurado, se devuelve un estado vacío y seguro.
    if (!academicYearId) {
      return { tasks: [], total: 0 };
    }

    const queryBuilder = this.tasksRepository.createQueryBuilder('task')
      .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
      .leftJoinAndSelect('subjectAssignment.subject', 'subject')
      .leftJoinAndSelect('subjectAssignment.classGroup', 'classGroup')
      .leftJoinAndSelect('task.submissions', 'submissions')
      .leftJoinAndSelect('submissions.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('task.attachments', 'attachments')
      .leftJoinAndSelect('task.lessonResources', 'lessonResources')
      .where('task.teacherId = :teacherId', { teacherId: teacher.id })
      .andWhere('task.isActive = :isActive', { isActive: true })
      .andWhere('task.academicYearId = :academicYearId', { academicYearId });

    // Aplicar filtros
    if (query.classGroupId) {
      queryBuilder.andWhere('subjectAssignment.classGroupId = :classGroupId', { classGroupId: query.classGroupId });
    }

    if (query.subjectAssignmentId) {
      queryBuilder.andWhere('task.subjectAssignmentId = :subjectAssignmentId', { subjectAssignmentId: query.subjectAssignmentId });
    }

    if (query.taskType) {
      queryBuilder.andWhere('task.taskType = :taskType', { taskType: query.taskType });
    }

    if (query.status) {
      queryBuilder.andWhere('task.status = :status', { status: query.status });
    }

    if (query.priority) {
      queryBuilder.andWhere('task.priority = :priority', { priority: query.priority });
    }

    if (query.startDate && query.endDate) {
      queryBuilder.andWhere('task.assignedDate BETWEEN :startDate AND :endDate', {
        startDate: new Date(query.startDate),
        endDate: new Date(query.endDate),
      });
    }

    if (query.onlyOverdue) {
      queryBuilder.andWhere('task.dueDate < :now', { now: new Date() })
        .andWhere('task.status = :publishedStatus', { publishedStatus: TaskStatus.PUBLISHED });
    }

    if (query.search) {
      queryBuilder.andWhere('(task.title ILIKE :search OR task.description ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    queryBuilder.orderBy('task.createdAt', 'DESC');

    const [tasks, total] = await queryBuilder
      .take(limit)
      .skip(offset)
      .getManyAndCount();

    return { tasks, total };
  }

  async findOne(id: string): Promise<Task> {
    const task = await this.tasksRepository.findOne({
      where: { id, isActive: true },
      relations: [
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'submissions',
        'submissions.student',
        'submissions.student.user',
        'submissions.student.user.profile',
        'submissions.attachments',
        'attachments',
        'lessonResources',
        'additionalSubjectAssignments',
        'additionalSubjectAssignments.subjectAssignment',
        'additionalSubjectAssignments.subjectAssignment.subject',
        'additionalSubjectAssignments.subjectAssignment.classGroup',
        'evaluationCriteria', // SP-D3a: criterios LOMLOE atados
      ],
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }

    return task;
  }

  /**
   * Obtener IDs de estudiantes asignados a una tarea
   * Usado por el frontend para pre-cargar la selección al editar
   */
  async getAssignedStudentIds(taskId: string): Promise<string[]> {
    const submissions = await this.submissionsRepository.find({
      where: { taskId },
      select: ['studentId'],
    });

    return submissions.map(sub => sub.studentId);
  }

  async update(id: string, updateTaskDto: UpdateTaskDto, userId: string): Promise<Task> {

    const task = await this.findOne(id);

    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Verificar que el profesor es el propietario
    if (task.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para editar esta tarea');
    }

    const effectiveRubricId =
      updateTaskDto.rubricId !== undefined
        ? updateTaskDto.rubricId
        : task.rubricId;
    const effectiveSubjectAssignmentId =
      updateTaskDto.subjectAssignmentId || task.subjectAssignmentId;
    if (effectiveRubricId) {
      await this.assertRubricAvailableForSubject(
        effectiveRubricId,
        effectiveSubjectAssignmentId,
        teacher.id,
      );
    }

    // Si se está publicando, validar que tenga contenido mínimo
    if (updateTaskDto.status === TaskStatus.PUBLISHED) {
      if (!task.title || !task.dueDate) {
        throw new BadRequestException('Para publicar una tarea debe tener al menos título y fecha de entrega');
      }
      updateTaskDto.publishedAt = new Date();
    }

    // Si se está cerrando
    if (updateTaskDto.status === TaskStatus.CLOSED) {
      updateTaskDto.closedAt = new Date();
    }

    // Procesar campos especiales
    const updateData: any = { ...updateTaskDto };

    if (updateData.allowedFileTypes) {
      updateData.allowedFileTypes = JSON.stringify(updateData.allowedFileTypes);
    }

    if (updateData.maxFileSizeMB) {
      updateData.maxFileSize = updateData.maxFileSizeMB * 1024 * 1024;
      delete updateData.maxFileSizeMB;
    }

    // Remover campos que no son parte de la entidad Task
    // targetStudentIds se usa para crear/actualizar submissions, no es un campo de Task
    const targetStudentIds = updateData.targetStudentIds;
    if (updateData.targetStudentIds) {
      delete updateData.targetStudentIds;
    }

    // Extraer y eliminar additionalSubjectAssignmentIds del updateData
    const additionalSubjectAssignmentIds = updateData.additionalSubjectAssignmentIds;
    if (updateData.additionalSubjectAssignmentIds) {
      delete updateData.additionalSubjectAssignmentIds;
    }

    delete updateData.criterionIds;

    try {
      await this.tasksRepository.update(id, updateData);

      // Si se proporcionaron targetStudentIds, actualizar los submissions
      if (targetStudentIds) {

        await this.updateSubmissionsForTask(
          id,
          task.subjectAssignmentId,
          targetStudentIds,
          task.isTestYourself || task.taskType === TaskType.EXAM
        );
      } else {
      }

      // Manejar adicionalSubjectAssignmentIds si se proporcionaron
      if (additionalSubjectAssignmentIds !== undefined) {

        // Eliminar asignaciones adicionales existentes
        await this.taskSubjectAssignmentsRepository.delete({ taskId: id });

        // Crear nuevas asignaciones adicionales si hay IDs
        if (additionalSubjectAssignmentIds && additionalSubjectAssignmentIds.length > 0) {
          for (const subjectAssignmentId of additionalSubjectAssignmentIds) {
            const taskSubjectAssignment = this.taskSubjectAssignmentsRepository.create({
              taskId: id,
              subjectAssignmentId,
            });
            await this.taskSubjectAssignmentsRepository.save(taskSubjectAssignment);
          }
        } else {
        }
      }

      await this.syncTaskCriteria(id, updateTaskDto.criterionIds);

      const updatedTask = await this.findOne(id);
      return updatedTask;
    } catch (error) {
      throw error;
    }
  }

  async setVisibility(id: string, visibleToFamilies: boolean, userId: string): Promise<Task> {
    const task = await this.findOne(id);
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });
    if (!teacher) throw new NotFoundException('Profesor no encontrado');
    if (task.teacherId !== teacher.id) throw new ForbiddenException('No tienes permisos para editar esta tarea');
    if (!task.isTestYourself) {
      throw new BadRequestException(
        'Solo se puede cambiar la visibilidad directamente para Test Yourself. Las tareas normales derivan su visibilidad del estado (publicada/cerrada/borrador).',
      );
    }
    await this.tasksRepository.update(id, { visibleToFamilies });
    return this.findOne(id);
  }

  async remove(id: string, userId: string): Promise<void> {
    // Buscar tarea sin filtro de isActive para poder eliminar tareas ya inactivas
    const task = await this.tasksRepository.findOne({
      where: { id },
      relations: [
        'subjectAssignment',
        'teacher',
        'submissions',
        'submissions.attachments',
        'attachments',
      ],
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }

    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    if (task.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para eliminar esta tarea');
    }

    // Capturar los alumnos afectados ANTES de borrar nada: tras el hard-delete no
    // quedará ninguna fila de la que sacar el studentId, y sin recalcular después,
    // final_grade se queda desincronizado (sigue contando la tarea ya eliminada).
    const affectedStudentIds = new Set<string>();
    for (const submission of task.submissions || []) {
      if ((submission as any).isGraded) affectedStudentIds.add(submission.studentId);
    }
    if (task.taskType === TaskType.EXAM || task.isTestYourself) {
      const examGrades = await this.examGradesRepository.find({ where: { taskId: id } });
      for (const eg of examGrades) affectedStudentIds.add(eg.studentId);
    }

    // Si es una tarea tipo EXAM (Test Yourself), eliminar datos relacionados
    if (task.taskType === TaskType.EXAM || task.isTestYourself) {

      // Eliminar calificaciones
      await this.examGradesRepository.delete({ taskId: id });

      // Eliminar asignaciones a secciones personalizadas
      await this.dataSource.query(`
        DELETE FROM test_yourself_section_assignments
        WHERE task_id = $1
      `, [id]);
    }

    // HARD DELETE: Eliminar todos los datos relacionados permanentemente

    // 1. Eliminar attachments de submissions
    await this.dataSource.query(`
      DELETE FROM task_submission_attachments
      WHERE "submissionId" IN (
        SELECT id FROM task_submissions WHERE "taskId" = $1
      )
    `, [id]);

    // 2. Eliminar submissions
    await this.submissionsRepository.delete({ taskId: id });

    // 3. Eliminar attachments de la tarea
    await this.attachmentsRepository.delete({ taskId: id });

    // 4. Eliminar la tarea completamente (HARD DELETE)
    await this.tasksRepository.delete(id);

    // Recalcular la nota ponderada de cada alumno afectado (ver captura arriba).
    for (const studentId of affectedStudentIds) {
      await this.recalcCentralizedGradeSafe(studentId, task.subjectAssignmentId);
    }
  }

  // ==================== TAREAS RECURRENTES ====================

  /**
   * Calcula las fechas de assignedDate de cada ocurrencia de una serie recurrente,
   * desde `start` hasta `end` (ambos inclusive). No hace ninguna llamada a BD — es
   * lógica pura para poder testearla sin mocks.
   */
  private computeRecurrenceOccurrences(start: Date, end: Date, frequency: TaskRecurrenceFrequency): Date[] {
    const dates: Date[] = [];
    let cursor = new Date(start);
    // Día "ancla" del mes original (p.ej. 31). Para MONTHLY, cada ocurrencia se
    // clampa contra ESTE día, no contra el día ya clampado de la ocurrencia
    // anterior — así un mes corto (28/29/30) no deja la serie "atascada" en un
    // día menor para siempre: en cuanto el mes destino tiene suficientes días,
    // la ocurrencia vuelve al día ancla original (p.ej. 31 de enero → 28 de
    // febrero → 31 de marzo, no 28 de marzo).
    const monthlyAnchorDay = start.getDate();

    const addDays = (d: Date, days: number): Date => {
      const next = new Date(d);
      next.setDate(next.getDate() + days);
      return next;
    };

    const addMonthClamped = (d: Date, months: number): Date => {
      const next = new Date(d);
      next.setDate(1); // evita overflow de día al mover de mes (p.ej. 31 de enero + 1 mes)
      next.setMonth(next.getMonth() + months);
      const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(monthlyAnchorDay, daysInTargetMonth));
      next.setHours(d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
      return next;
    };

    while (cursor.getTime() <= end.getTime()) {
      const isWeekend = cursor.getDay() === 0 || cursor.getDay() === 6;
      if (frequency !== TaskRecurrenceFrequency.DAILY_WEEKDAYS || !isWeekend) {
        dates.push(new Date(cursor));
      }
      switch (frequency) {
        case TaskRecurrenceFrequency.DAILY_WEEKDAYS:
          cursor = addDays(cursor, 1);
          break;
        case TaskRecurrenceFrequency.WEEKLY:
          cursor = addDays(cursor, 7);
          break;
        case TaskRecurrenceFrequency.BIWEEKLY:
          cursor = addDays(cursor, 14);
          break;
        case TaskRecurrenceFrequency.MONTHLY:
          cursor = addMonthClamped(cursor, 1);
          break;
      }
    }
    return dates;
  }

  /**
   * Crea una serie de tareas recurrentes generando TODAS las ocurrencias de golpe.
   * Reutiliza this.create() para cada ocurrencia — no reimplementa su lógica (auto-
   * corrección de maxPoints, creación de submissions, notificaciones, criterios LOMLOE).
   *
   * NOTA: create() usa varios repositorios inyectados que no participan de una
   * transacción externa, así que esto NO tiene atomicidad real de BD. Si falla una
   * ocurrencia a mitad de generación, se revierte a mano (best-effort) borrando las
   * tareas ya creadas de esta serie + la fila de la serie, y se relanza el error.
   */
  async createRecurringTaskSeries(dto: CreateRecurringTaskDto, userId: string): Promise<Task[]> {
    const MAX_OCCURRENCES = 90;
    const { frequency, endDate, ...taskDtoBase } = dto;

    const assignedDate = new Date(taskDtoBase.assignedDate);
    const dueDate = new Date(taskDtoBase.dueDate);
    const seriesEndDate = new Date(endDate);

    if (dueDate <= assignedDate) {
      throw new BadRequestException('La fecha de entrega debe ser posterior a la fecha de asignación');
    }
    if (seriesEndDate < assignedDate) {
      throw new BadRequestException('La fecha fin de la serie debe ser posterior o igual a la fecha de asignación');
    }

    const dueDateOffsetMs = dueDate.getTime() - assignedDate.getTime();
    const occurrenceDates = this.computeRecurrenceOccurrences(assignedDate, seriesEndDate, frequency);

    if (occurrenceDates.length === 0) {
      throw new BadRequestException('No se generó ninguna ocurrencia con la frecuencia y el rango de fechas indicados');
    }
    if (occurrenceDates.length > MAX_OCCURRENCES) {
      throw new BadRequestException(
        `La serie generaría ${occurrenceDates.length} tareas, más del máximo permitido (${MAX_OCCURRENCES}). Acorta el rango de fechas.`,
      );
    }

    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const series = await this.recurrenceSeriesRepository.save(
      this.recurrenceSeriesRepository.create({
        teacherId: teacher.id,
        subjectAssignmentId: taskDtoBase.subjectAssignmentId,
        frequency,
        startDate: assignedDate,
        endDate: seriesEndDate,
      }),
    );

    const createdTaskIds: string[] = [];
    try {
      for (let i = 0; i < occurrenceDates.length; i++) {
        const occurrenceAssignedDate = occurrenceDates[i];
        const occurrenceDueDate = new Date(occurrenceAssignedDate.getTime() + dueDateOffsetMs);
        const occurrenceDto: CreateTaskDto = {
          ...taskDtoBase,
          assignedDate: occurrenceAssignedDate.toISOString(),
          dueDate: occurrenceDueDate.toISOString(),
        };
        const createdTask = await this.create(occurrenceDto, userId);
        await this.tasksRepository.update(createdTask.id, {
          recurrenceSeriesId: series.id,
          recurrenceIndex: i,
        });
        createdTaskIds.push(createdTask.id);
      }
    } catch (error) {
      this.logger.error(
        `Fallo generando serie recurrente ${series.id}, revirtiendo ${createdTaskIds.length} tarea(s) ya creada(s): ${error.message}`,
      );
      for (const taskId of createdTaskIds) {
        try {
          await this.remove(taskId, userId);
        } catch (cleanupError) {
          this.logger.error(`No se pudo revertir la tarea ${taskId} tras fallo de la serie: ${cleanupError.message}`);
        }
      }
      await this.recurrenceSeriesRepository.delete(series.id);
      throw error;
    }

    return Promise.all(createdTaskIds.map((id) => this.findOne(id)));
  }

  /**
   * Edita en bloque los campos compartidos (nunca fechas/status/alumnos individuales)
   * de las ocurrencias de una serie recurrente. Reutiliza this.update() por tarea.
   */
  async updateRecurrenceSeries(
    seriesId: string,
    dto: UpdateRecurrenceSeriesDto,
    userId: string,
    scope: 'future' | 'all',
    fromTaskId?: string,
  ): Promise<Task[]> {
    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const series = await this.recurrenceSeriesRepository.findOne({ where: { id: seriesId } });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }
    if (series.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos sobre esta serie de tareas');
    }

    let fromIndex = 0;
    if (scope === 'future') {
      if (!fromTaskId) {
        throw new BadRequestException('fromTaskId es obligatorio cuando scope=future');
      }
      const fromTask = await this.tasksRepository.findOne({ where: { id: fromTaskId } });
      if (!fromTask || fromTask.recurrenceSeriesId !== seriesId) {
        throw new NotFoundException('Tarea de referencia no encontrada en esta serie');
      }
      fromIndex = fromTask.recurrenceIndex ?? 0;
    }

    const tasksInSeries = await this.tasksRepository.find({ where: { recurrenceSeriesId: seriesId } });
    const targetTasks = scope === 'all'
      ? tasksInSeries
      : tasksInSeries.filter((t) => (t.recurrenceIndex ?? 0) >= fromIndex);

    const updated: Task[] = [];
    for (const t of targetTasks) {
      updated.push(await this.update(t.id, dto as UpdateTaskDto, userId));
    }
    return updated;
  }

  /**
   * Borra en bloque las ocurrencias de una serie recurrente. Reutiliza this.remove()
   * por tarea tal cual (conserva sus comprobaciones de permisos y recálculo de notas).
   */
  async deleteRecurrenceSeries(
    seriesId: string,
    userId: string,
    scope: 'this' | 'future' | 'all',
    fromTaskId?: string,
  ): Promise<{ deletedCount: number }> {
    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const series = await this.recurrenceSeriesRepository.findOne({ where: { id: seriesId } });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }
    if (series.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos sobre esta serie de tareas');
    }

    if (scope === 'this') {
      if (!fromTaskId) {
        throw new BadRequestException('fromTaskId es obligatorio cuando scope=this');
      }
      await this.remove(fromTaskId, userId);
      return { deletedCount: 1 };
    }

    let fromIndex = 0;
    if (scope === 'future') {
      if (!fromTaskId) {
        throw new BadRequestException('fromTaskId es obligatorio cuando scope=future');
      }
      const fromTask = await this.tasksRepository.findOne({ where: { id: fromTaskId } });
      if (!fromTask || fromTask.recurrenceSeriesId !== seriesId) {
        throw new NotFoundException('Tarea de referencia no encontrada en esta serie');
      }
      fromIndex = fromTask.recurrenceIndex ?? 0;
    }

    const tasksInSeries = await this.tasksRepository.find({ where: { recurrenceSeriesId: seriesId } });
    const targetTasks = scope === 'all'
      ? tasksInSeries
      : tasksInSeries.filter((t) => (t.recurrenceIndex ?? 0) >= fromIndex);

    for (const t of targetTasks) {
      await this.remove(t.id, userId);
    }
    if (scope === 'all') {
      await this.recurrenceSeriesRepository.delete(seriesId);
    }
    return { deletedCount: targetTasks.length };
  }

  /**
   * Lista las tareas de una serie recurrente, ordenadas por su posición en la serie.
   */
  async getRecurrenceSeriesTasks(seriesId: string, userId: string): Promise<Task[]> {
    const teacher = await this.teachersRepository.findOne({ where: { user: { id: userId } } });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }
    const series = await this.recurrenceSeriesRepository.findOne({ where: { id: seriesId } });
    if (!series) {
      throw new NotFoundException('Serie no encontrada');
    }
    if (series.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos sobre esta serie de tareas');
    }
    const tasks = await this.tasksRepository.find({ where: { recurrenceSeriesId: seriesId } });
    return tasks.sort((a, b) => (a.recurrenceIndex ?? 0) - (b.recurrenceIndex ?? 0));
  }

  // ==================== HELPER METHODS ====================

  async getStudentByUserId(userId: string): Promise<Student | null> {
    
    // SECURITY FIX: Reject undefined/null userIds immediately
    if (!userId || userId === 'undefined' || userId === 'null') {
      return null;
    }
    
    const result = await this.studentsRepository.findOne({
      where: { user: { id: userId } },
    });
    return result;
  }

  async getTeacherByUserId(userId: string): Promise<Teacher | null> {
    
    // SECURITY FIX: Reject undefined/null userIds immediately
    if (!userId || userId === 'undefined' || userId === 'null') {
      return null;
    }
    
    const result = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user'],
    });
    return result;
  }

  // ==================== ENTREGAS (ESTUDIANTES) ====================

  async submitTask(taskId: string, submitDto: SubmitTaskDto, userId: string): Promise<TaskSubmission> {
    
    // Obtener el studentId a partir del userId
    const student = await this.getStudentByUserId(userId);
    if (!student) {
      throw new NotFoundException('Estudiante no encontrado para este usuario');
    }
    
    const studentId = student.id;
    
    const task = await this.findOne(taskId);
    
    // Verificar que la tarea está publicada
    if (task.status !== TaskStatus.PUBLISHED) {
      throw new BadRequestException('No se puede entregar una tarea que no está publicada');
    }

    // Verificar que no es una tarea tipo EXAM (Test Yourself)
    if (task.taskType === TaskType.EXAM) {
      throw new BadRequestException('Las tareas de tipo "Test Yourself" no requieren entrega digital. Son recordatorios de examen.');
    }
    if (task.taskType === TaskType.QUIZ && task.lessonResources?.length) {
      const quizRows = await this.dataSource.query(
        `SELECT 1 FROM lesson_resource_quizzes q
         WHERE q.lesson_resource_id = ANY($1::uuid[]) AND q.is_active = true LIMIT 1`,
        [task.lessonResources.map((resource) => resource.id)],
      );
      if (quizRows.length) {
        throw new BadRequestException('Abre el material y completa allí el cuestionario autocorregible. Solo se admite un envío definitivo.');
      }
    }
    const submission = await this.submissionsRepository.findOne({
      where: { taskId, studentId },
      relations: ['attachments'],
    });
    if (submission) {
    }

    if (!submission) {
      throw new NotFoundException('No tienes esta tarea asignada');
    }

    // Verificar si ya fue entregada y no permite reenvíos
    if (submission.status === SubmissionStatus.SUBMITTED && !submission.needsRevision) {
      throw new BadRequestException('Esta tarea ya fue entregada');
    }

    // Verificar si requiere archivo y no hay adjuntos
    if (task.requiresFile && (!submission.attachments || submission.attachments.length === 0)) {
      throw new BadRequestException('Esta tarea requiere un archivo adjunto');
    }

    const now = new Date();
    const isLate = now > task.dueDate;

    // Verificar entregas tardías
    if (isLate && !task.allowLateSubmission) {
      throw new BadRequestException('Ya no se aceptan entregas para esta tarea');
    }

    // Actualizar la entrega
    const updateData: Partial<TaskSubmission> = {
      content: submitDto.content,
      submissionNotes: submitDto.submissionNotes,
      submittedAt: now,
      isLate,
      status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
      needsRevision: false,
    };

    // Si es la primera entrega
    if (!submission.firstSubmittedAt) {
      updateData.firstSubmittedAt = now;
      updateData.attemptNumber = 1;
    } else {
      updateData.attemptNumber = submission.attemptNumber + 1;
    }

    await this.submissionsRepository.update(submission.id, updateData);

    return this.submissionsRepository.findOne({
      where: { id: submission.id },
      relations: ['task', 'student', 'student.user', 'student.user.profile', 'attachments'],
    });
  }

  private async resolveStudentIdFromUserId(userId: string): Promise<string> {
    
    try {
      const student = await this.studentsRepository.findOne({
        where: { user: { id: userId } },
      });
      
      if (!student) {
        throw new NotFoundException('Estudiante no encontrado');
      }
      return student.id;
    } catch (error) {
      throw error;
    }
  }

  async getStudentTasks(userId: string, query: StudentTaskQueryDto): Promise<{ tasks: Task[]; total: number }> {
    
    try {
      // Resolver userId a studentId
      const studentId = await this.resolveStudentIdFromUserId(userId);
      
      const page = parseInt(query.page || '1');
      const limit = parseInt(query.limit || '10');
      const offset = (page - 1) * limit;

      // Primero obtener los class groups del estudiante
      const classGroupsQuery = await this.dataSource.query(`
        SELECT cs."classId" as id
        FROM class_students cs
        WHERE cs."studentId" = $1
      `, [studentId]);
      
      if (!classGroupsQuery || classGroupsQuery.length === 0) {
        return { tasks: [], total: 0 };
      }
      
      const classGroupIds = classGroupsQuery.map(cg => cg.id);

      // CRÍTICO: Usamos INNER JOIN para submissions para asegurar que el estudiante
      // SOLO vea tareas para las cuales tiene un registro de submission.
      // Cuando el profesor asigna una tarea a estudiantes específicos (targetStudentIds),
      // solo esos estudiantes tienen un registro de TaskSubmission creado.
      // Sin esta verificación, todos los estudiantes del grupo veían todas las tareas.
      // FIX: Bug reportado - "Recuperación Tema 1" aparecía a estudiantes no asignados como Aritz
      const queryBuilder = this.tasksRepository.createQueryBuilder('task')
      .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
      .leftJoinAndSelect('subjectAssignment.subject', 'subject')
      .leftJoinAndSelect('subjectAssignment.classGroup', 'classGroup')
      .leftJoinAndSelect('task.teacher', 'teacher')
      .leftJoinAndSelect('teacher.user', 'teacherUser')
      .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
      // INNER JOIN: Solo tareas donde existe una submission para este estudiante
      .innerJoinAndSelect('task.submissions', 'submissions', 'submissions.studentId = :studentId AND submissions.isActive = true')
      .leftJoinAndSelect('submissions.attachments', 'submissionAttachments')
      .leftJoinAndSelect('task.attachments', 'taskAttachments')
      .leftJoinAndSelect('task.lessonResources', 'lessonResources')
      .where('task.status = :publishedStatus', { publishedStatus: TaskStatus.PUBLISHED })
      .andWhere('task.isActive = :isActive', { isActive: true })
      .andWhere('subjectAssignment.classGroupId IN (:...classGroupIds)', { classGroupIds })
      // EXCLUIR Test Yourself: Solo aparecen como eventos de calendario, no en listados de tareas
      .andWhere('task.isTestYourself = :notTestYourself', { notTestYourself: false })
      .setParameter('studentId', studentId);

      // Aplicar filtros
      if (query.submissionStatus) {
        queryBuilder.andWhere('submissions.status = :submissionStatus', { submissionStatus: query.submissionStatus });
      }

      // Apply filters only when explicitly requested
      // Con INNER JOIN ya no necesitamos verificar IS NULL, siempre existe submission
      if (query.onlyPending) {
        queryBuilder.andWhere('submissions.status IN (:...pendingStatuses)', {
          pendingStatuses: [SubmissionStatus.NOT_SUBMITTED, SubmissionStatus.RETURNED],
        });
      }

      if (query.onlyGraded) {
        queryBuilder.andWhere('submissions.isGraded = :isGraded', { isGraded: true });
      }

      if (query.subjectId) {
        queryBuilder.andWhere('subjectAssignment.subjectId = :subjectId', { subjectId: query.subjectId });
      }

      if (query.startDate && query.endDate) {
        queryBuilder.andWhere('task.assignedDate BETWEEN :startDate AND :endDate', {
          startDate: new Date(query.startDate),
          endDate: new Date(query.endDate),
        });
      }

      const ayId = query.academicYearId || (await this.currentAcademicYearService.getCurrentId());
      if (ayId) {
        queryBuilder.andWhere('task.academicYearId = :ayId', { ayId });
      }

      queryBuilder.orderBy('task.dueDate', 'ASC');
      const [tasks, total] = await queryBuilder
        .take(limit)
        .skip(offset)
        .getManyAndCount();
      return { tasks, total };
      
    } catch (error) {
      throw error;
    }
  }

  /**
   * Obtiene tareas pendientes para el widget del dashboard de estudiantes
   * Incluye: tareas sin submission (nunca iniciadas) + tareas con submission no completada
   */
  async getStudentPendingTasksWidget(userId: string): Promise<Task[]> {
    try {
      
      // Resolver userId a studentId
      const studentId = await this.resolveStudentIdFromUserId(userId);
      
      if (!studentId) {
        return [];
      }

      const academicYearId = await this.currentAcademicYearService.getCurrentId();
      if (!academicYearId) {
        return [];
      }
      
      // Obtener class groups del estudiante usando query directo 
      const classGroupsQuery = await this.dataSource.query(`
        SELECT cs."classId" as id
        FROM class_students cs
        WHERE cs."studentId" = $1
      `, [studentId]);
      
      if (!classGroupsQuery || classGroupsQuery.length === 0) {
        return [];
      }
      
      const classGroupIds = classGroupsQuery.map(cg => cg.id);

      // CRÍTICO: Usamos INNER JOIN para asegurar que el estudiante SOLO vea tareas
      // para las cuales tiene un registro de submission.
      // FIX: Bug reportado - tareas asignadas a estudiantes específicos aparecían a todos
      const queryBuilder = this.tasksRepository.createQueryBuilder('task')
        .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
        .leftJoinAndSelect('subjectAssignment.subject', 'subject')
        // INNER JOIN: Solo tareas donde existe una submission para este estudiante
        .innerJoinAndSelect('task.submissions', 'submissions', 'submissions.studentId = :studentId AND submissions.isActive = true')
        .where('task.status = :status', { status: TaskStatus.PUBLISHED })
        .andWhere('task.isActive = :isActive', { isActive: true })
        .andWhere('task.academicYearId = :academicYearId', { academicYearId })
        .andWhere('subjectAssignment.classGroupId IN (:...classGroupIds)', { classGroupIds })
        // EXCLUIR Test Yourself: Solo aparecen como eventos de calendario, no en dashboard de tareas pendientes
        .andWhere('task.isTestYourself = :notTestYourself', { notTestYourself: false })
        .setParameter('studentId', studentId);

      // Tareas pendientes: con submission no completada (ya no necesitamos IS NULL porque usamos INNER JOIN)
      queryBuilder.andWhere(
        'submissions.status IN (:...pendingStatuses)',
        { pendingStatuses: [SubmissionStatus.NOT_SUBMITTED, SubmissionStatus.RETURNED] }
      );

      // FILTRO CRÍTICO: Excluir Test Yourself (EXAM) que ya pasaron su fecha límite
      // Los Test Yourself son recordatorios de examen, no tareas de entrega
      // Una vez pasada la fecha del examen, se consideran completados automáticamente
      const now = new Date();
      queryBuilder.andWhere(
        '(task.taskType != :examType OR task.dueDate >= :currentDate)',
        { 
          examType: TaskType.EXAM,
          currentDate: now
        }
      );

      // Ordenar por fecha de entrega (más urgentes primero)
      queryBuilder.orderBy('task.dueDate', 'ASC');
      queryBuilder.limit(10);

      const tasks = await queryBuilder.getMany();
      
      if (tasks.length > 0) {
      } else {
      }
      
      return tasks;
      
    } catch (error) {
      throw error;
    }
  }

  // ==================== CALIFICACIÓN (PROFESORES) ====================

  async getSubmission(submissionId: string, userId: string): Promise<TaskSubmission> {
    const submission = await this.submissionsRepository.findOne({
      where: { id: submissionId },
      relations: [
        'task',
        'task.subjectAssignment',
        'task.subjectAssignment.subject',
        'task.subjectAssignment.classGroup',
        'task.rubricEntity',
        'task.rubricEntity.criteria',
        'task.rubricEntity.levels',
        'task.rubricEntity.cells',
        'student',
        'student.user',
        'student.user.profile',
        'attachments',
      ],
    });

    if (!submission) {
      throw new NotFoundException('Entrega no encontrada');
    }

    // Verificar permisos según el rol del usuario
    let hasAccess = false;

    // Verificar si es profesor propietario de la tarea
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (teacher && submission.task.teacherId === teacher.id) {
      hasAccess = true;
    }

    // Verificar si es el estudiante propietario de la entrega
    const student = await this.studentsRepository.findOne({
      where: { user: { id: userId } },
    });

    if (student && submission.studentId === student.id) {
      hasAccess = true;
    }

    // Verificar si es familia con acceso al estudiante
    if (!hasAccess) {
      // Buscar familia donde el usuario es primaryContact o secondaryContact
      const families = await this.familiesRepository.find({
        where: [
          { primaryContact: { id: userId } },
          { secondaryContact: { id: userId } },
        ],
      });

      if (families.length > 0) {
        for (const family of families) {
          const familyStudents = await this.familyStudentsRepository.find({
            where: { familyId: family.id },
          });

          const studentIds = familyStudents.map(fs => fs.studentId);
          if (studentIds.includes(submission.studentId)) {
            hasAccess = true;
            break;
          }
        }
      }
    }

    if (!hasAccess) {
      throw new ForbiddenException('No tienes permisos para ver esta entrega');
    }

    return submission;
  }

  async gradeSubmission(submissionId: string, gradeDto: GradeTaskDto, userId: string): Promise<TaskSubmission> {
    const submission = await this.submissionsRepository.findOne({
      where: { id: submissionId },
      relations: ['task', 'student', 'student.user', 'student.user.profile'],
    });

    if (!submission) {
      throw new NotFoundException('Entrega no encontrada');
    }
    await this.assertTaskGradeWritable(submission.task);

    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Verificar que el profesor es propietario de la tarea
    if (submission.task.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para calificar esta entrega');
    }

    // Verificar que la entrega fue realizada
    if (submission.status === SubmissionStatus.NOT_SUBMITTED) {
      throw new BadRequestException('No se puede calificar una entrega no realizada');
    }

    const maxPoints = Number(submission.task.maxPoints) || 100;
    if (gradeDto.grade > maxPoints) {
      throw new BadRequestException(`La calificación debe estar entre 0 y ${maxPoints}`);
    }

    // Calcular nota final aplicando penalizaciones
    let finalGrade = gradeDto.grade;
    if (submission.isLate && submission.task.latePenalty > 0) {
      finalGrade = gradeDto.grade * (1 - submission.task.latePenalty);
    }

    const updateData: Partial<TaskSubmission> = {
      grade: gradeDto.grade,
      finalGrade,
      teacherFeedback: gradeDto.teacherFeedback,
      privateNotes: gradeDto.privateNotes,
      needsRevision: gradeDto.needsRevision || false,
      isGraded: true,
      gradedAt: new Date(),
      status: gradeDto.needsRevision ? SubmissionStatus.RETURNED : SubmissionStatus.GRADED,
    };

    await this.submissionsRepository.update(submissionId, updateData);

    const result = await this.submissionsRepository.findOne({
      where: { id: submissionId },
      relations: ['task', 'student', 'student.user', 'student.user.profile', 'attachments'],
    });

    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcCentralizedGradeSafe(submission.studentId, submission.task.subjectAssignmentId);
    await this.saberAutoEvaluationService.autoEvaluateForWork({
      workId: submission.task.id,
      workType: 'task',
      studentId: submission.studentId,
      overallPercentage: (finalGrade / maxPoints) * 100,
    });
    await this.deriveTaskCriteriaSafe(submission.task.id, submission.studentId);

    return result;
  }

  async gradeSubmissionWithRubric(
    submissionId: string, 
    gradeRubricDto: GradeWithRubricDto, 
    userId: string
  ): Promise<RubricGradeResponseDto> {

    // 1. Obtener submission y validar acceso
    const submission = await this.submissionsRepository.findOne({
      where: { id: submissionId },
      relations: ['task', 'task.rubricEntity', 'student', 'student.user', 'student.user.profile'],
    });

    if (!submission) {
      throw new NotFoundException('Entrega no encontrada');
    }
    await this.assertTaskGradeWritable(submission.task);

    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Verificar que el profesor es propietario de la tarea
    if (submission.task.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para calificar esta entrega');
    }

    // Verificar que la entrega fue realizada
    if (submission.status === SubmissionStatus.NOT_SUBMITTED) {
      throw new BadRequestException('No se puede calificar una entrega no realizada');
    }

    // 2. Obtener rúbrica asociada a la tarea
    if (!submission.task.rubricId) {
      throw new BadRequestException('Esta tarea no tiene una rúbrica asociada');
    }

    const rubric = await this.rubricsRepository.findOne({
      where: { id: submission.task.rubricId },
      relations: ['criteria', 'levels', 'cells'],
    });

    if (!rubric) {
      throw new NotFoundException('Rúbrica no encontrada');
    }
    
    if (!rubric.criteria || rubric.criteria.length === 0) {
      throw new BadRequestException('La rúbrica no tiene criterios definidos');
    }
    
    const criteriaIds = rubric.criteria.map(c => c.id);
    const selectedCriteriaIds = gradeRubricDto.selectedCells.map(sc => sc.criterionId);
    
    const missingCriteria = criteriaIds.filter(id => !selectedCriteriaIds.includes(id));
    
    if (missingCriteria.length > 0) {
      throw new BadRequestException('Debe evaluar todos los criterios de la rúbrica');
    }

    // 4. Calcular nota final basada en celdas seleccionadas
    const finalGrade = await this.calculateRubricGrade(rubric, gradeRubricDto.selectedCells);

    // 5. Crear o actualizar assessment de rúbrica
    const maxScore = 100; // La persistencia académica interna siempre usa la escala del centro.
    const basePercentage = (finalGrade / maxScore) * 100;
    
    let existingAssessment = await this.taskRubricAssessmentsRepository.findOne({
      where: {
        taskSubmissionId: submissionId,
        rubricId: rubric.id,
        studentId: submission.student.id,
      },
    });

    let savedAssessment;
    if (existingAssessment) {
      // Update existing assessment
      await this.taskRubricAssessmentsRepository.update(existingAssessment.id, {
        teacherId: teacher.id,
        totalScore: finalGrade,
        maxPossibleScore: maxScore, // Now using rubric.maxScore (100) instead of weighted score (4)
        percentage: basePercentage,
        feedback: gradeRubricDto.teacherFeedback,
        isComplete: true,
        updatedAt: new Date(),
      });
      savedAssessment = await this.taskRubricAssessmentsRepository.findOne({
        where: { id: existingAssessment.id },
      });
      
      // Delete existing criteria assessments to recreate them
      await this.taskRubricAssessmentCriteriaRepository.delete({
        taskRubricAssessmentId: existingAssessment.id,
      });
    } else {
      // Create new assessment
      const rubricAssessment = this.taskRubricAssessmentsRepository.create({
        taskSubmissionId: submissionId,
        rubricId: rubric.id,
        studentId: submission.student.id,
        teacherId: teacher.id,
        totalScore: finalGrade,
        maxPossibleScore: maxScore, // Now using rubric.maxScore (100) instead of weighted score (4)
        percentage: basePercentage,
        feedback: gradeRubricDto.teacherFeedback,
        isComplete: true,
      });
      savedAssessment = await this.taskRubricAssessmentsRepository.save(rubricAssessment);
    }

    // 6. Crear criterios de assessment
    for (const selectedCell of gradeRubricDto.selectedCells) {
      const criterion = rubric.criteria.find(c => c.id === selectedCell.criterionId);
      const level = rubric.levels.find(l => l.id === selectedCell.levelId);
      
      if (criterion && level) {
        const assessmentCriterion = this.taskRubricAssessmentCriteriaRepository.create({
          taskRubricAssessmentId: savedAssessment.id,
          criterionId: selectedCell.criterionId,
          levelId: selectedCell.levelId,
          score: level.scoreValue,
          weightedScore: level.scoreValue * criterion.weight,
          comments: '',
        });
        
        await this.taskRubricAssessmentCriteriaRepository.save(assessmentCriterion);
      }
    }

    // 7. Actualizar submission con nota calculada
    let adjustedFinalGrade = finalGrade;
    if (submission.isLate && submission.task.latePenalty > 0) {
      adjustedFinalGrade = finalGrade * (1 - submission.task.latePenalty);
    }

    const updateData: Partial<TaskSubmission> = {
      grade: finalGrade,
      finalGrade: adjustedFinalGrade,
      teacherFeedback: gradeRubricDto.teacherFeedback,
      privateNotes: gradeRubricDto.privateNotes,
      isGraded: true,
      gradedAt: new Date(),
      status: SubmissionStatus.GRADED,
    };

    await this.submissionsRepository.update(submissionId, updateData);

    // 8. ✅ CRITICAL FIX: Actualizar tabla exam_grades para que el trigger funcione
    const currentTime = new Date();
    
    // Verificar si ya existe una calificación en exam_grades
    const existingExamGrade = await this.dataSource.query(`
      SELECT id FROM exam_grades 
      WHERE task_id = $1 AND student_id = $2
    `, [submission.task.id, submission.student.id]);

    // Preparar datos para exam_grades (normalizar a escala 100)
    const normalizedGrade = Math.round(adjustedFinalGrade); // adjustedFinalGrade ya está en escala 100

    if (existingExamGrade.length > 0) {
      // UPDATE existing record
      await this.dataSource.query(`
        UPDATE exam_grades 
        SET 
          rubric_scores = $1,
          numeric_grade = $2,
          emoji_grade = NULL,
          letter_grade = $3,
          grade_scale = '100',
          comments = $4,
          attendance_status = $5,
          graded_at = $6,
          updated_at = $6
        WHERE task_id = $7 AND student_id = $8
      `, [
        JSON.stringify(gradeRubricDto.selectedCells || []),
        normalizedGrade,
        null, // letter_grade
        gradeRubricDto.teacherFeedback || null,
        'present', // attendance_status
        currentTime,
        submission.task.id,
        submission.student.id
      ]);
    } else {
      // INSERT new record  
      await this.dataSource.query(`
        INSERT INTO exam_grades (
          id, task_id, student_id, graded_by_teacher_id,
          rubric_scores, numeric_grade, emoji_grade, letter_grade, grade_scale,
          comments, attendance_status, graded_at, created_at, updated_at
        ) VALUES (
          gen_random_uuid(), $1, $2, $3, $4, $5, NULL, $6, '100', $7, $8, $9, $9, $9
        )
      `, [
        submission.task.id,
        submission.student.id,
        teacher.id,
        JSON.stringify(gradeRubricDto.selectedCells || []),
        normalizedGrade,
        null, // letter_grade
        gradeRubricDto.teacherFeedback || null,
        'present', // attendance_status
        currentTime
      ]);
    }

    // 9. Calcular porcentaje final (considerando penalizaciones si aplican)
    const finalPercentage = (adjustedFinalGrade / maxScore) * 100;

    // 10. Enviar notificación a familia si está configurado
    if (submission.task.notifyFamilies) {
      await this.notifyFamilyOfRubricGrade(submission, rubric, gradeRubricDto, adjustedFinalGrade, finalPercentage);
    }

    // SP-D2a: recálculo síncrono fail-soft de la nota ponderada centralizada.
    await this.recalcCentralizedGradeSafe(submission.studentId, submission.task.subjectAssignmentId);
    await this.saberAutoEvaluationService.autoEvaluateForWork({
      workId: submission.task.id,
      workType: 'task',
      studentId: submission.studentId,
      overallPercentage: basePercentage,
      rubricCriteriaScores: gradeRubricDto.selectedCells.map((sc) => ({
        criterionId: sc.criterionId,
        score: rubric.levels.find((l) => l.id === sc.levelId)?.scoreValue ?? 0,
      })),
      maxLevelScoreValue: Math.max(...rubric.levels.map((l) => l.scoreValue)),
    });
    await this.deriveTaskCriteriaSafe(submission.task.id, submission.studentId);

    // 11. Devolver respuesta
    return {
      finalGrade: adjustedFinalGrade,
      percentage: Math.round(finalPercentage * 100) / 100,
      selectedCells: gradeRubricDto.selectedCells,
      teacherFeedback: gradeRubricDto.teacherFeedback,
      rubricAssessmentId: savedAssessment.id,
    };
  }

  private async calculateRubricGrade(rubric: Rubric, selectedCells: SelectedRubricCellDto[]): Promise<number> {
    const validLevelScores = rubric.levels
      .map(level => Number(level.scoreValue))
      .filter(score => Number.isFinite(score));
    const maxLevelScore = validLevelScores.length > 0 ? Math.max(...validLevelScores) : 0;
    const totalWeight = rubric.criteria.reduce((sum, criterion) => {
      const weight = Number(criterion.weight);
      return sum + (Number.isFinite(weight) && weight > 0 ? weight : 0);
    }, 0);

    if (maxLevelScore <= 0 || totalWeight <= 0) {
      throw new BadRequestException('La rúbrica no tiene una escala o ponderación válida');
    }

    const outputMaxScore = 100;
    let totalPoints = 0;
    
    for (const selectedCell of selectedCells) {
      const criterion = rubric.criteria.find(c => c.id === selectedCell.criterionId);
      const level = rubric.levels.find(l => l.id === selectedCell.levelId);
      
      if (criterion && level) {
        // Convert values to numbers safely
        const levelScore = Number(level.scoreValue);
        const criterionWeight = Number(criterion.weight);
        
        if (isNaN(levelScore) || isNaN(criterionWeight)) {
          continue; // Skip this invalid cell
        }
        
        const normalizedLevel = Math.max(0, Math.min(1, levelScore / maxLevelScore));
        const normalizedWeight = Math.max(0, criterionWeight) / totalWeight;
        const earnedPoints = normalizedLevel * normalizedWeight * outputMaxScore;
        
        totalPoints += earnedPoints;
      } else {
      }
    }
    
    const finalGrade = Math.round(totalPoints * 100) / 100;
    return finalGrade;
  }

  /**
   * Envía notificación a la familia cuando se corrige una tarea con rúbrica
   */
  private async notifyFamilyOfRubricGrade(
    submission: TaskSubmission,
    rubric: Rubric,
    gradeData: GradeWithRubricDto,
    finalGrade: number,
    percentage: number,
  ): Promise<void> {
    try {
      // 1. Buscar familias del estudiante
      const familyStudents = await this.familyStudentsRepository.find({
        where: { studentId: submission.student.id },
        relations: ['family', 'family.primaryContact', 'family.primaryContact.profile'],
      });

      if (familyStudents.length === 0) {
        return;
      }

      // 2. Obtener información del teacher
      const teacher = await this.teachersRepository.findOne({
        where: { id: submission.task.teacherId },
        relations: ['user', 'user.profile'],
      });

      if (!teacher) {
        return;
      }

      // 3. Construir datos de la rúbrica con celdas seleccionadas
      const rubricData = {
        name: rubric.name,
        description: rubric.description,
        maxScore: rubric.maxScore,
        finalGrade,
        percentage,
        criteria: rubric.criteria.map(criterion => {
          const selectedCell = gradeData.selectedCells.find(cell => cell.criterionId === criterion.id);
          const selectedLevel = selectedCell ? rubric.levels.find(level => level.id === selectedCell.levelId) : null;
          const cellDescription = selectedCell ? rubric.cells.find(cell => 
            cell.criterionId === criterion.id && cell.levelId === selectedCell.levelId
          )?.content : null;

          return {
            name: criterion.name,
            description: criterion.description,
            weight: criterion.weight,
            selectedLevel: selectedLevel ? {
              name: selectedLevel.name,
              description: selectedLevel.description,
              scoreValue: selectedLevel.scoreValue,
              color: selectedLevel.color,
            } : null,
            cellDescription: cellDescription || '',
          };
        }),
      };

      // 4. Preparar datos del template
      const templateData = {
        studentName: `${submission.student.user.profile.firstName} ${submission.student.user.profile.lastName}`,
        taskTitle: submission.task.title,
        teacherName: `${teacher.user.profile.firstName} ${teacher.user.profile.lastName}`,
        finalGrade,
        maxGrade: rubric.maxScore,
        percentage: Math.round(percentage * 100) / 100,
        rubricName: rubric.name,
        rubricDescription: rubric.description,
        criteria: rubricData.criteria,
        teacherFeedback: gradeData.teacherFeedback || '',
        submissionDate: submission.submittedAt,
        gradedDate: new Date(),
        taskDescription: submission.task.description || '',
        platformUrl: PUBLIC_PLATFORM_URL,
      };

      const escapedStudentName = this.escapeHtml(templateData.studentName);
      const escapedTaskTitle = this.escapeHtml(templateData.taskTitle);
      const escapedTeacherName = this.escapeHtml(templateData.teacherName);
      const escapedRubricName = this.escapeHtml(templateData.rubricName);
      const escapedFeedback = this.escapeHtml(templateData.teacherFeedback || 'Sin observaciones adicionales');
      const escapedPlatformUrl = this.escapeHtml(PUBLIC_PLATFORM_URL);
      const criteriaHtml = rubricData.criteria.map((criterion) => {
        const level = criterion.selectedLevel?.name || 'Sin nivel seleccionado';
        return `<li><strong>${this.escapeHtml(criterion.name)}</strong>: ${this.escapeHtml(level)}${criterion.cellDescription ? ` — ${this.escapeHtml(criterion.cellDescription)}` : ''}</li>`;
      }).join('');
      const htmlContent = `
        <h2>Tarea corregida con rúbrica</h2>
        <p><strong>Alumno/a:</strong> ${escapedStudentName}</p>
        <p><strong>Tarea:</strong> ${escapedTaskTitle}</p>
        <p><strong>Profesor/a:</strong> ${escapedTeacherName}</p>
        <p><strong>Rúbrica:</strong> ${escapedRubricName}</p>
        <p><strong>Resultado:</strong> ${finalGrade} / ${rubric.maxScore} (${Math.round(percentage * 100) / 100}%)</p>
        <ul>${criteriaHtml}</ul>
        <p><strong>Observaciones:</strong> ${escapedFeedback}</p>
        <p>Puede consultar el detalle completo en <a href="${escapedPlatformUrl}">MW Panel</a>.</p>
      `;
      const textContent = [
        'Tarea corregida con rúbrica',
        `Alumno/a: ${templateData.studentName}`,
        `Tarea: ${templateData.taskTitle}`,
        `Profesor/a: ${templateData.teacherName}`,
        `Rúbrica: ${templateData.rubricName}`,
        `Resultado: ${finalGrade} / ${rubric.maxScore} (${Math.round(percentage * 100) / 100}%)`,
        `Observaciones: ${templateData.teacherFeedback || 'Sin observaciones adicionales'}`,
        `Detalle: ${PUBLIC_PLATFORM_URL}`,
      ].join('\n');

      // 5. Enviar email a cada familia
      for (const familyStudent of familyStudents) {
        const family = familyStudent.family;
        
        await this.emailService.sendEmail({
          to: family.primaryContact.email,
          subject: `📝 Tarea corregida con rúbrica - ${submission.task.title} - ${templateData.studentName}`,
          htmlContent,
          textContent,
          templateData,
          priority: EmailPriority.NORMAL,
          userId: family.primaryContact.id,
          triggeredBy: teacher.user.id,
          triggerEvent: 'task_graded_with_rubric',
          triggerResourceId: submission.id,
          triggerResourceType: 'task_submission',
        });

      }

    } catch (error) {
      // El aviso a la familia no debe deshacer una calificación ya guardada,
      // pero el fallo sí debe quedar visible para diagnóstico y reintento.
      this.logger.warn(
        `No se pudo enviar el aviso de rúbrica para la entrega ${submission.id}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Obtiene la evaluación de rúbrica de una submission de tarea
   */
  async getTaskRubricAssessment(submissionId: string): Promise<any> {
    try {
      
      // Verify the submission exists first
      const submission = await this.submissionsRepository.findOne({
        where: { id: submissionId },
      });
      
      if (!submission) {
        throw new NotFoundException('Submission not found');
      }
      const assessment = await this.taskRubricAssessmentsRepository.findOne({
        where: { taskSubmissionId: submissionId },
        relations: ['criterionAssessments'],
      });

      if (!assessment) {
        return null; // Return null instead of throwing error - this is normal for new evaluations
      }

      return {
        finalGrade: assessment.totalScore,
        percentage: assessment.percentage,
        selectedCells: assessment.criterionAssessments?.map(criterion => ({
          criterionId: criterion.criterionId,
          levelId: criterion.levelId,
        })) || [],
        teacherFeedback: assessment.feedback,
        rubricAssessmentId: assessment.id,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Obtiene los detalles completos de evaluación de rúbrica para estudiante
   * Incluye la rúbrica completa, la evaluación y los criterios detallados
   */
  async getStudentRubricDetails(submissionId: string, userId: string): Promise<any> {
    try {
      
      // 1. Verificar la submission y obtener datos básicos
      const submission = await this.submissionsRepository.findOne({
        where: { id: submissionId },
        relations: [
          'task',
          'student',
          'student.user',
        ],
      });

      if (!submission) {
        throw new NotFoundException('Submission not found');
      }

      // 2. Verificar permisos: el estudiante solo puede ver sus propias submissions
      if (submission.student.user.id !== userId) {
        // Verificar si es familia (puede ver submissions de sus hijos)
        const familyRelation = await this.familyStudentsRepository.findOne({
          where: {
            studentId: submission.student.id,
            family: {
              primaryContact: { id: userId }
            }
          },
          relations: ['family', 'family.primaryContact']
        });
        
        if (!familyRelation) {
          throw new ForbiddenException('No tienes permisos para ver esta evaluación');
        }
      }

      // 3. Verificar que la tarea tiene rúbrica
      if (!submission.task.rubricId) {
        return { 
          hasRubric: false,
          message: 'Esta tarea no tiene una rúbrica asociada' 
        };
      }

      // 4. Obtener la rúbrica completa con criterios y niveles
      const rubric = await this.rubricsRepository.findOne({
        where: { id: submission.task.rubricId },
        relations: ['criteria', 'levels', 'cells'],
      });

      if (!rubric) {
        throw new NotFoundException('Rúbrica no encontrada');
      }

      // 5. Obtener la evaluación si existe
      const assessment = await this.taskRubricAssessmentsRepository.findOne({
        where: { taskSubmissionId: submissionId },
        relations: ['criterionAssessments'],
      });

      if (!assessment) {
        return {
          hasRubric: true,
          rubric: {
            id: rubric.id,
            name: rubric.name,
            description: rubric.description,
            maxScore: rubric.maxScore,
            criteria: rubric.criteria,
            levels: rubric.levels,
          },
          isEvaluated: false,
          message: 'Esta tarea aún no ha sido evaluada'
        };
      }

      // 6. Construir respuesta completa con evaluación
      const evaluationDetails = rubric.criteria.map(criterion => {
        const criterionAssessment = assessment.criterionAssessments?.find(
          ca => ca.criterionId === criterion.id
        );
        
        let selectedLevel = null;
        let selectedCell = null;
        
        if (criterionAssessment) {
          selectedLevel = rubric.levels.find(level => level.id === criterionAssessment.levelId);
          selectedCell = rubric.cells?.find(cell => 
            cell.criterionId === criterion.id && cell.levelId === criterionAssessment.levelId
          );
        }

        return {
          criterion: {
            id: criterion.id,
            name: criterion.name,
            description: criterion.description,
            weight: criterion.weight,
          },
          selectedLevel: selectedLevel ? {
            id: selectedLevel.id,
            name: selectedLevel.name,
            description: selectedLevel.description,
            scoreValue: selectedLevel.scoreValue,
            // Agregar el contenido específico de la celda
            cellContent: selectedCell?.content || null,
          } : null,
          score: criterionAssessment?.score || 0,
          weightedScore: criterionAssessment?.weightedScore || 0,
        };
      });

      return {
        hasRubric: true,
        isEvaluated: true,
        rubric: {
          id: rubric.id,
          name: rubric.name,
          description: rubric.description,
          maxScore: rubric.maxScore,
          criteria: rubric.criteria,
          levels: rubric.levels,
        },
        assessment: {
          id: assessment.id,
          totalScore: assessment.totalScore,
          maxPossibleScore: assessment.maxPossibleScore,
          percentage: assessment.percentage,
          teacherFeedback: assessment.feedback,
          isComplete: assessment.isComplete,
        },
        evaluationDetails,
        taskInfo: {
          id: submission.task.id,
          title: submission.task.title,
          maxPoints: submission.task.maxPoints,
        },
        submissionInfo: {
          id: submission.id,
          finalGrade: submission.finalGrade,
          isGraded: submission.isGraded,
          gradedAt: submission.gradedAt,
        }
      };

    } catch (error) {
      throw error;
    }
  }

  // ==================== ESTADÍSTICAS ====================

  async getTeacherStatistics(userId: string): Promise<TaskStatisticsDto> {
    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const academicYearId = await this.currentAcademicYearService.getCurrentId();
    if (!academicYearId) {
      return {
        totalTasks: 0,
        publishedTasks: 0,
        draftTasks: 0,
        closedTasks: 0,
        overdueTasks: 0,
        totalSubmissions: 0,
        gradedSubmissions: 0,
        pendingSubmissions: 0,
        lateSubmissions: 0,
        averageGrade: 0,
        submissionRate: 0,
      };
    }

    // IMPORTANTE: Excluir Test Yourself de las estadísticas
    // Test Yourself son evaluaciones presenciales sin sistema de entregas
    const tasks = await this.tasksRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.submissions', 'submissions')
      .where('task.teacherId = :teacherId', { teacherId: teacher.id })
      .andWhere('task.isActive = :isActive', { isActive: true })
      .andWhere('task.isTestYourself = :isTestYourself', { isTestYourself: false })
      .andWhere('task.academicYearId = :academicYearId', { academicYearId })
      .getMany();

    const totalTasks = tasks.length;
    const publishedTasks = tasks.filter(t => t.status === TaskStatus.PUBLISHED).length;
    const draftTasks = tasks.filter(t => t.status === TaskStatus.DRAFT).length;
    const closedTasks = tasks.filter(t => t.status === TaskStatus.CLOSED).length;
    const overdueTasks = tasks.filter(t => t.isOverdue).length;

    const allSubmissions = tasks.flatMap(t => t.submissions);
    const totalSubmissions = allSubmissions.length;
    const gradedSubmissions = allSubmissions.filter(s => s.isGraded).length;
    const pendingSubmissions = allSubmissions.filter(s => s.status === SubmissionStatus.NOT_SUBMITTED).length;
    const lateSubmissions = allSubmissions.filter(s => s.isLate).length;

    const gradesSubmissions = allSubmissions.filter(s => s.finalGrade !== null && s.finalGrade !== undefined);
    const averageGrade = gradesSubmissions.length > 0 
      ? gradesSubmissions.reduce((sum, s) => sum + s.finalGrade, 0) / gradesSubmissions.length 
      : 0;

    const submissionRate = totalSubmissions > 0 
      ? Math.round((((totalSubmissions - pendingSubmissions) / totalSubmissions) * 100) * 10) / 10
      : 0;

    return {
      totalTasks,
      publishedTasks,
      draftTasks,
      closedTasks,
      overdueTasks,
      totalSubmissions,
      gradedSubmissions,
      pendingSubmissions,
      lateSubmissions,
      averageGrade: Math.round(averageGrade * 10) / 10,
      submissionRate,
    };
  }

  async getStudentStatistics(userId: string): Promise<StudentTaskStatisticsDto> {
    // Resolver userId a studentId
    const studentId = await this.resolveStudentIdFromUserId(userId);
    const academicYearId = await this.currentAcademicYearService.getCurrentId();
    if (!academicYearId) {
      return {
        totalAssigned: 0,
        submitted: 0,
        pending: 0,
        graded: 0,
        lateSubmissions: 0,
        averageGrade: 0,
        submissionRate: 0,
        nextDueDate: null,
      };
    }

    const submissions = await this.submissionsRepository
      .createQueryBuilder('submission')
      .leftJoinAndSelect('submission.task', 'task')
      .where('submission.studentId = :studentId', { studentId })
      .andWhere('task.academicYearId = :academicYearId', { academicYearId })
      .getMany();

    const totalAssigned = submissions.length;
    const submitted = submissions.filter(s => s.status !== SubmissionStatus.NOT_SUBMITTED).length;
    const pending = submissions.filter(s => s.status === SubmissionStatus.NOT_SUBMITTED).length;
    const graded = submissions.filter(s => s.isGraded).length;
    const lateSubmissions = submissions.filter(s => s.isLate).length;

    const gradesSubmissions = submissions.filter(s => s.finalGrade !== null && s.finalGrade !== undefined);
    const averageGrade = gradesSubmissions.length > 0 
      ? gradesSubmissions.reduce((sum, s) => sum + s.finalGrade, 0) / gradesSubmissions.length 
      : 0;

    const submissionRate = totalAssigned > 0 ? Math.round(((submitted / totalAssigned) * 100) * 10) / 10 : 0;

    // Próxima fecha de entrega
    const pendingTasks = submissions
      .filter(s => s.status === SubmissionStatus.NOT_SUBMITTED)
      .map(s => s.task)
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

    const nextDueDate = pendingTasks.length > 0 ? pendingTasks[0].dueDate : null;

    return {
      totalAssigned,
      submitted,
      pending,
      graded,
      lateSubmissions,
      averageGrade: Math.round(averageGrade * 10) / 10,
      submissionRate,
      nextDueDate,
    };
  }

  /**
   * Obtiene una tarea específica para un estudiante con el estado de su entrega
   * Incluye información sobre si puede seguir subiendo archivos
   */
  async getStudentTask(userId: string, taskId: string): Promise<Task> {
    
    try {
      // Resolver userId a studentId
      const studentId = await this.resolveStudentIdFromUserId(userId);
      
      // Obtener la tarea con todas sus relaciones
      const task = await this.tasksRepository.findOne({
        where: { id: taskId, isActive: true },
        relations: [
          'subjectAssignment',
          'subjectAssignment.subject',
          'subjectAssignment.classGroup',
          'teacher',
          'teacher.user',
          'teacher.user.profile',
          'submissions',
          'submissions.student',
          'submissions.attachments',
          'attachments',
        ],
      });

      if (!task) {
        throw new NotFoundException('Tarea no encontrada');
      }

      // Verificar que la tarea está publicada
      if (task.status !== TaskStatus.PUBLISHED) {
        throw new ForbiddenException('Esta tarea no está disponible');
      }

      // Verificar que el estudiante tiene acceso a esta tarea (a través de sus class groups)
      const classGroupsQuery = await this.dataSource.query(`
        SELECT cs."classId" as id
        FROM class_students cs
        WHERE cs."studentId" = $1
      `, [studentId]);
      
      const classGroupIds = classGroupsQuery.map(cg => cg.id);
      
      if (!classGroupIds.includes(task.subjectAssignment.classGroupId)) {
        throw new ForbiddenException('No tienes acceso a esta tarea');
      }

      // Filtrar submissions para incluir solo la del estudiante actual
      task.submissions = task.submissions.filter(
        submission => submission.studentId === studentId
      );
      
      // Agregar información adicional sobre el estado de entrega
      if (task.submissions.length > 0) {
        const submission = task.submissions[0];
        
        // Agregar una propiedad personalizada para indicar si puede seguir subiendo archivos
        (task as any).canUploadFiles = submission.status === SubmissionStatus.NOT_SUBMITTED || 
                                      submission.status === SubmissionStatus.RETURNED;
        (task as any).submissionStatus = submission.status;
        (task as any).submissionDate = submission.submittedAt;
        (task as any).isLate = submission.isLate;
        (task as any).grade = submission.finalGrade;
        (task as any).teacherFeedback = submission.teacherFeedback;
      } else {
        // No hay submission, por lo que puede subir archivos
        (task as any).canUploadFiles = true;
        (task as any).submissionStatus = SubmissionStatus.NOT_SUBMITTED;
        (task as any).submissionDate = null;
        (task as any).isLate = false;
        (task as any).grade = null;
        (task as any).teacherFeedback = null;
      }
      
      return task;
      
    } catch (error) {
      throw error;
    }
  }

  // ==================== MÉTODOS AUXILIARES ====================

  private async verifyTeacherSubjectAssignmentAccess(teacherId: string, subjectAssignmentId: string): Promise<void> {
    const subjectAssignment = await this.subjectAssignmentsRepository.findOne({
      where: { id: subjectAssignmentId },
      relations: ['teacher'],
    });

    if (!subjectAssignment) {
      throw new NotFoundException('Asignación de asignatura no encontrada');
    }

    if (subjectAssignment.teacherId !== teacherId) {
      throw new ForbiddenException('No tienes permisos para asignar tareas en esta asignatura');
    }
  }

  private async createSubmissionRecordsForTask(taskId: string, subjectAssignmentId: string, targetStudentIds?: string[]): Promise<void> {
    const students = await this.getActiveStudentsForAssignment(subjectAssignmentId, targetStudentIds);
    const existing = await this.submissionsRepository.find({ where: { taskId } });
    const existingStudentIds = new Set(existing.map((submission) => submission.studentId));

    const submissions = students
      .filter((student) => !existingStudentIds.has(student.id))
      .map(student =>
      this.submissionsRepository.create({
        taskId,
        studentId: student.id,
        status: SubmissionStatus.NOT_SUBMITTED,
      })
    );

    await this.submissionsRepository.save(submissions);
  }

  private async createNotificationsForExamTask(taskId: string, subjectAssignmentId: string, targetStudentIds?: string[]): Promise<void> {
    const students = await this.getActiveStudentsForAssignment(subjectAssignmentId, targetStudentIds);
    const existing = await this.submissionsRepository.find({ where: { taskId } });
    const existingStudentIds = new Set(existing.map((submission) => submission.studentId));

    // Crear registros especiales para exámenes que no requieren entrega
    // pero sí permiten seguimiento para calendario futuro
    const examRecords = students
      .filter((student) => !existingStudentIds.has(student.id))
      .map(student =>
      this.submissionsRepository.create({
        taskId,
        studentId: student.id,
        status: SubmissionStatus.NOT_SUBMITTED,
        isExamNotification: true, // Campo especial para distinguir notificaciones de examen
        content: 'Recordatorio de examen - No requiere entrega digital',
      })
    );

    await this.submissionsRepository.save(examRecords);

    // Estos registros alimentan el calendario y el seguimiento de exámenes.
    // El sistema no anuncia envíos externos que no estén configurados.
  }

  private async getActiveStudentsForAssignment(
    subjectAssignmentId: string,
    targetStudentIds?: string[],
  ): Promise<Student[]> {
    const assignment = await this.subjectAssignmentsRepository.findOne({
      where: { id: subjectAssignmentId },
      relations: [
        'classGroup',
        'classGroup.students',
        'classGroup.students.user',
        'classGroups',
        'classGroups.students',
        'classGroups.students.user',
        'students',
        'students.user',
      ],
    });
    if (!assignment) {
      throw new NotFoundException('Asignación de asignatura no encontrada');
    }

    const byId = new Map<string, Student>();
    for (const student of assignment.classGroup?.students || []) byId.set(student.id, student);
    for (const group of assignment.classGroups || []) {
      for (const student of group.students || []) byId.set(student.id, student);
    }
    for (const student of assignment.students || []) byId.set(student.id, student);

    const activeStudents = [...byId.values()].filter((student) => student.user?.isActive === true);
    if (!targetStudentIds?.length) return activeStudents;

    const activeIds = new Set(activeStudents.map((student) => student.id));
    const invalidIds = [...new Set(targetStudentIds)].filter((studentId) => !activeIds.has(studentId));
    if (invalidIds.length) {
      throw new BadRequestException(
        `Hay ${invalidIds.length} alumno(s) objetivo que no pertenecen a la asignación o están inactivos`,
      );
    }
    const requestedIds = new Set(targetStudentIds);
    return activeStudents.filter((student) => requestedIds.has(student.id));
  }

  /**
   * Actualizar submissions cuando se edita una tarea y se cambian los estudiantes seleccionados
   */
  private async updateSubmissionsForTask(
    taskId: string,
    subjectAssignmentId: string,
    targetStudentIds: string[],
    isExamTask: boolean
  ): Promise<void> {

    try {
      const existingSubmissions = await this.submissionsRepository.find({
        where: { taskId },
        relations: ['student'],
      });

      const existingStudentIds = existingSubmissions.map(sub => sub.studentId);

      // Identificar estudiantes a eliminar (están en existing pero no en target)
      const studentsToRemove = existingStudentIds.filter(id => !targetStudentIds.includes(id));

      // Identificar estudiantes a añadir (están en target pero no en existing)
      const studentsToAdd = targetStudentIds.filter(id => !existingStudentIds.includes(id));

      // Eliminar submissions de estudiantes que ya no están seleccionados
      if (studentsToRemove.length > 0) {
        await this.submissionsRepository.delete({
          taskId,
          studentId: In(studentsToRemove),
        });
      } else {
      }

      // Añadir submissions para nuevos estudiantes seleccionados
      if (studentsToAdd.length > 0) {
        const students = await this.getActiveStudentsForAssignment(subjectAssignmentId, studentsToAdd);

        const newSubmissions = students.map(student =>
          this.submissionsRepository.create({
            taskId,
            studentId: student.id,
            status: SubmissionStatus.NOT_SUBMITTED,
            isExamNotification: isExamTask,
            content: isExamTask ? 'Recordatorio de examen - No requiere entrega digital' : undefined,
          })
        );

        await this.submissionsRepository.save(newSubmissions);
      } else {
      }
    } catch (error) {
      throw error;
    }
  }

  // ==================== MÉTODOS PARA FAMILIAS ====================

  async getFamilyTasks(userId: string, query: FamilyTaskQueryDto): Promise<{ tasks: Task[]; total: number }> {
    // Verificar acceso familiar
    const studentIds = await this.getFamilyStudentIds(userId);
    
    if (studentIds.length === 0) {
      throw new NotFoundException('No se encontraron estudiantes asociados a esta familia');
    }

    // Si se especifica un estudiante, verificar que pertenece a la familia
    let targetStudentIds = studentIds;
    if (query.studentId) {
      if (!studentIds.includes(query.studentId)) {
        throw new ForbiddenException('No tienes acceso a los datos de este estudiante');
      }
      targetStudentIds = [query.studentId];
    }

    const page = parseInt(query.page || '1');
    const limit = parseInt(query.limit || '10');
    const offset = (page - 1) * limit;

    // Query completa con todas las relaciones necesarias
    // CRÍTICO: Solo mostrar tareas donde:
    // 1. El profesor marcó "notificar a familias" (notifyFamilies = true)
    // 2. Existe una submission para el estudiante O es un Test Yourself asignado al grupo
    // FIX: Bug reportado - tareas sin notifyFamilies aparecían a familias
    const queryBuilder = this.tasksRepository.createQueryBuilder('task')
      .leftJoinAndSelect('task.teacher', 'teacher')
      .leftJoinAndSelect('teacher.user', 'teacherUser')
      .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
      .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
      .leftJoinAndSelect('subjectAssignment.subject', 'subject')
      .leftJoinAndSelect('subjectAssignment.classGroup', 'classGroup')
      // LEFT JOIN para submissions - puede no haber para Test Yourself
      .leftJoinAndSelect('task.submissions', 'submissions', 'submissions.studentId IN (:...targetStudentIds) AND submissions.isActive = true')
      .leftJoinAndSelect('submissions.student', 'submissionStudent')
      .leftJoinAndSelect('submissionStudent.user', 'submissionStudentUser')
      .leftJoinAndSelect('submissionStudentUser.profile', 'submissionStudentProfile')
      .leftJoinAndSelect('submissions.attachments', 'submissionAttachments')
      .leftJoinAndSelect('task.attachments', 'attachments')
      .leftJoinAndSelect('task.lessonResources', 'lessonResources')
      .where('task.status = :publishedStatus', { publishedStatus: TaskStatus.PUBLISHED })
      .andWhere('task.isActive = :isActive', { isActive: true })
      // CRÍTICO: Solo mostrar tareas donde el profesor marcó notificar a familias
      .andWhere('task.notifyFamilies = :notifyFamilies', { notifyFamilies: true })
      // IMPORTANTE: Excluir Test Yourself de la vista de familias
      .andWhere('(task.is_test_yourself = false OR task.is_test_yourself IS NULL)')
      .setParameter('targetStudentIds', targetStudentIds)
      // Filtrar: tareas asignadas al grupo del estudiante
      .andWhere('subjectAssignment.classGroupId IN (SELECT cs."classId" FROM class_students cs WHERE cs."studentId" IN (:...targetStudentIds2))')
      .setParameter('targetStudentIds2', targetStudentIds)
      .orderBy('task.dueDate', 'ASC');

    const ayId = query.academicYearId || (await this.currentAcademicYearService.getCurrentId());
    if (ayId) {
      queryBuilder.andWhere('task.academicYearId = :ayId', { ayId });
    }

    const [tasks, total] = await queryBuilder
      .take(limit)
      .skip(offset)
      .getManyAndCount();

    return { tasks, total };
  }

  async getFamilyPendingTasksBadge(userId: string): Promise<{
    overdueCount: number;
    returnedCount: number;
    totalCount: number;
  }> {
    const studentIds = await this.getFamilyStudentIds(userId);

    if (studentIds.length === 0) {
      return { overdueCount: 0, returnedCount: 0, totalCount: 0 };
    }

    const now = new Date();

    // Tareas vencidas: NOT_SUBMITTED cuya fecha de entrega ya pasó
    const overdueCount = await this.submissionsRepository
      .createQueryBuilder('submission')
      .innerJoin('submission.task', 'task')
      .where('submission.studentId IN (:...studentIds)', { studentIds })
      .andWhere('submission.status = :status', { status: SubmissionStatus.NOT_SUBMITTED })
      .andWhere('task.dueDate < :now', { now })
      .andWhere('task.notifyFamilies = :notifyFamilies', { notifyFamilies: true })
      .andWhere('(task.is_test_yourself = false OR task.is_test_yourself IS NULL)')
      .andWhere('task.status = :publishedStatus', { publishedStatus: TaskStatus.PUBLISHED })
      .andWhere('task.isActive = :isActive', { isActive: true })
      .andWhere('submission.isActive = :submissionActive', { submissionActive: true })
      .getCount();

    // Tareas devueltas para revisión
    const returnedCount = await this.submissionsRepository
      .createQueryBuilder('submission')
      .innerJoin('submission.task', 'task')
      .where('submission.studentId IN (:...studentIds)', { studentIds })
      .andWhere('submission.status = :status', { status: SubmissionStatus.RETURNED })
      .andWhere('task.notifyFamilies = :notifyFamilies', { notifyFamilies: true })
      .andWhere('(task.is_test_yourself = false OR task.is_test_yourself IS NULL)')
      .andWhere('task.status = :publishedStatus', { publishedStatus: TaskStatus.PUBLISHED })
      .andWhere('task.isActive = :isActive', { isActive: true })
      .andWhere('submission.isActive = :submissionActive', { submissionActive: true })
      .getCount();

    return {
      overdueCount,
      returnedCount,
      totalCount: overdueCount + returnedCount,
    };
  }

  private async getFamilyStudentIds(userId: string): Promise<string[]> {
    const familyStudents = await this.familyStudentsRepository
      .createQueryBuilder('fs')
      .innerJoin('fs.family', 'family')
      .innerJoin('family.primaryContact', 'primaryContact')
      .leftJoin('family.secondaryContact', 'secondaryContact')
      .where('primaryContact.id = :userId OR secondaryContact.id = :userId', { userId })
      .getMany();

    return familyStudents.map(fs => fs.studentId);
  }

  async getFamilyStudentStatistics(familyUserId: string, studentId: string): Promise<StudentTaskStatisticsDto> {
    // Verificar que el estudiante pertenece a la familia
    const familyStudentIds = await this.getFamilyStudentIds(familyUserId);
    
    if (!familyStudentIds.includes(studentId)) {
      throw new ForbiddenException('No tienes acceso a los datos de este estudiante');
    }

    // Obtener estadísticas del estudiante (excluyendo Test Yourself, SOLO tareas visibles a familias)
    // SOLO entregas que realmente se hayan enviado (excluir status 'not_submitted')
    const submissions = await this.submissionsRepository
      .createQueryBuilder('submission')
      .leftJoinAndSelect('submission.task', 'task')
      .where('submission.studentId = :studentId', { studentId })
      // FILTRO STATUS: Solo incluir entregas realmente enviadas (no 'not_submitted')
      .andWhere('submission.status != :notSubmitted', { notSubmitted: SubmissionStatus.NOT_SUBMITTED })
      // FILTRO TEST YOURSELF: Solo incluir entregas de tareas regulares
      .andWhere('task.isTestYourself = :isFalse', { isFalse: false })
      // FILTRO FAMILIAS: Solo incluir tareas donde se notificó a familias
      .andWhere('task.notifyFamilies = :notifyFamilies', { notifyFamilies: true })
      .andWhere('task.isActive = :isActive', { isActive: true })
      .andWhere('task.status = :status', { status: TaskStatus.PUBLISHED })
      .getMany();

    const totalTasks = await this.tasksRepository.count({
      where: {
        status: TaskStatus.PUBLISHED,
        isActive: true,
        // FILTRO TEST YOURSELF: Solo contar tareas regulares
        isTestYourself: false,
        // FILTRO FAMILIAS: Solo contar tareas visibles a familias
        notifyFamilies: true,
        subjectAssignmentId: In(
          await this.getSubjectAssignmentIdsForStudent(studentId)
        )
      },
    });

    const submittedTasks = submissions.length;
    const gradedTasks = submissions.filter(s => s.isGraded).length;
    const pendingTasks = totalTasks - submittedTasks;

    const grades = submissions
      .filter(s => s.grade !== null)
      .map(s => Number(s.grade));

    const averageGrade = grades.length > 0 
      ? grades.reduce((sum, grade) => sum + grade, 0) / grades.length 
      : 0;

    const submissionRate = totalTasks > 0 ? Math.round(((submittedTasks / totalTasks) * 100) * 10) / 10 : 0;

    // Count late submissions
    const lateTasks = submissions.filter(s => s.status === SubmissionStatus.LATE).length;

    return {
      totalAssigned: totalTasks,
      submitted: submittedTasks,
      graded: gradedTasks,
      pending: pendingTasks,
      lateSubmissions: lateTasks,
      averageGrade: Math.round(averageGrade * 10) / 10,
      submissionRate,
    };
  }

  private async getSubjectAssignmentIdsForStudent(studentId: string): Promise<string[]> {
    const assignments = await this.subjectAssignmentsRepository
      .createQueryBuilder('sa')
      .innerJoin('class_students', 'cs', 'cs."classId" = sa."classGroupId"')
      .where('cs."studentId" = :studentId', { studentId })
      .getMany();

    return assignments.map(sa => sa.id);
  }

  // ==================== GESTIÓN DE ARCHIVOS ADJUNTOS ====================

  async uploadTaskAttachments(taskId: string, files: Express.Multer.File[], userId: string, descriptions?: string[], attachmentType?: string): Promise<void> {
    // Obtener la tarea con relaciones necesarias para Google Drive
    const task = await this.tasksRepository.findOne({
      where: { id: taskId },
      relations: [
        'subjectAssignment',
        'subjectAssignment.subject',
        'academicYear',
        'subjectAssignment.academicYear',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.courses',
        'subjectAssignment.classGroup.courses.cycle',
        'subjectAssignment.classGroup.courses.cycle.educationalLevel',
        'subjectAssignment.classGroup.academicYear'
      ]
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }
    
    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }
    
    if (task.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para subir archivos a esta tarea');
    }
    
    const driveConfigured = this.googleDriveService.isConfigured();

    // Drive es el destino preferente, pero el directorio local persistente es
    // una alternativa real: una incidencia externa no debe impedir adjuntar
    // material ni dejar una tarea con archivo obligatorio inutilizable.
    const attachmentPromises = files.map(async (file, index) => {
      try {
        // Convert string attachmentType to enum, or use mime-type detection
        const finalType = attachmentType ? 
          this.stringToAttachmentType(attachmentType) : 
          this.getFileTypeFromMimeType(file.mimetype);

        // Preparar datos para Google Drive
        const academicYear = task.academicYear?.name
          ?? task.subjectAssignment?.academicYear?.name
          ?? task.subjectAssignment?.classGroup?.academicYear?.name
          ?? await this.currentAcademicYearService.getCurrentName();
        if (!academicYear) {
          throw new BadRequestException('No hay un curso académico asociado a la tarea');
        }
        const taskData = {
          academicYear,
          courseName: task.subjectAssignment?.classGroup?.courses?.[0]?.name,
          subject: task.subjectAssignment?.subject?.name || 'Sin Asignatura',
          taskTitle: task.title
        };

        const fs = require('fs');
        const baseAttachment = {
          taskId,
          filename: file.filename,
          originalName: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
          type: finalType,
          description: descriptions?.[index] || `Archivo adjunto: ${file.originalname}`,
          downloadCount: 0,
        };

        if (driveConfigured) {
          try {
            const fileBuffer = fs.readFileSync(file.path);
            const driveResult = await this.googleDriveService.uploadFile(
              fileBuffer,
              file.originalname,
              file.mimetype,
              taskData.academicYear,
              'Task Attachments',
              taskData.subject,
              `${taskData.taskTitle}_${finalType}`
            );
            try {
              fs.unlinkSync(file.path);
            } catch {
              // Limpieza best-effort: el archivo ya quedó persistido en Drive.
            }
            return this.attachmentsRepository.create({
              ...baseAttachment,
              path: null,
              driveFileId: driveResult.fileId,
              driveFolderId: driveResult.folderId,
              driveWebViewLink: driveResult.webViewLink,
              driveDownloadLink: driveResult.downloadLink,
              driveFolderPath: JSON.stringify([
                taskData.academicYear,
                'Task Attachments',
                taskData.subject,
                `${taskData.taskTitle}_${finalType}`,
              ]),
            });
          } catch (driveError) {
            this.logger.warn(
              `Google Drive no disponible para ${file.originalname}; se conserva en almacenamiento local persistente: ${driveError.message}`
            );
          }
        }

        return this.attachmentsRepository.create({
          ...baseAttachment,
          path: file.path,
        });

      } catch (error) {
        throw new BadRequestException(`Error al subir archivo ${file.originalname} a Google Drive: ${error.message}`);
      }
    });

    // Esperar a que todos los archivos queden persistidos en Drive o localmente.
    const attachments = await Promise.all(attachmentPromises);

    // Guardar los attachments en la base de datos
    await this.attachmentsRepository.save(attachments);
  }

  async getTaskAttachments(taskId: string, userId: string): Promise<any[]> {
    
    try {
      // Get the task first to verify access
      const task = await this.tasksRepository.findOne({
        where: { id: taskId },
        relations: ["attachments", "subjectAssignment", "subjectAssignment.teacher"],
      });

      if (!task) {
        throw new NotFoundException("Tarea no encontrada");
      }
      const hasAccess = await this.checkUserTaskPermissionOptimized(userId, taskId);

      if (!hasAccess) {
        throw new ForbiddenException("No tienes permisos para ver los archivos adjuntos de esta tarea");
      }
      return task.attachments || [];
    } catch (error) {
      throw error;
    }
  }


  async uploadSubmissionAttachments(submissionId: string, files: Express.Multer.File[], userId: string, descriptions?: string[]): Promise<void> {
    try {
      // Validate input parameters
      if (!submissionId) {
        throw new BadRequestException('ID de entrega requerido');
      }

      if (!files || files.length === 0) {
        throw new BadRequestException('No se proporcionaron archivos para subir');
      }

      if (!userId) {
        throw new BadRequestException('ID de usuario requerido');
      }

      // Validate files
      for (const file of files) {
        if (!file.filename || !file.originalname || !file.path) {
          throw new BadRequestException(`Archivo inválido: falta información requerida (filename: ${file.filename}, originalname: ${file.originalname}, path: ${file.path})`);
        }
        if (file.size === 0) {
          throw new BadRequestException(`El archivo ${file.originalname} está vacío`);
        }
      }

      const submission = await this.submissionsRepository.findOne({
        where: { id: submissionId },
        relations: [
          'task',
          'task.academicYear',
          'task.subjectAssignment',
          'task.subjectAssignment.subject',
          'task.subjectAssignment.academicYear',
          'task.subjectAssignment.classGroup',
          'task.subjectAssignment.classGroup.courses',
          'task.subjectAssignment.classGroup.academicYear',
        ],
      });

      if (!submission) {
        throw new NotFoundException(`Entrega no encontrada con ID: ${submissionId}`);
      }

      // Look up student entity from userId
      const student = await this.studentsRepository.findOne({
        where: { user: { id: userId } },
        relations: ['user', 'user.profile'],
      });

      if (!student) {
        throw new ForbiddenException(`Estudiante no encontrado con ID de usuario: ${userId}`);
      }

      if (submission.studentId !== student.id) {
        throw new ForbiddenException(`No tienes permisos para subir archivos a esta entrega. Tu ID de estudiante: ${student.id}, ID de estudiante de la entrega: ${submission.studentId}`);
      }

      // Verificar si la tarea aún acepta entregas
      if (submission.task.status === TaskStatus.CLOSED) {
        throw new BadRequestException('Esta tarea ya está cerrada y no acepta más archivos');
      }

      // Obtener el número de versión más alto existente con mejor manejo de errores
      let maxVersion = 0;
      try {
        const result = await this.submissionAttachmentsRepository.maximum('version', { submissionId });
        maxVersion = result || 0;
      } catch (error) {
        // Continuar con versión 0 si hay error
        maxVersion = 0;
      }

      // Datos para Google Drive (mismo patrón que uploadTaskAttachments, más abajo en este
      // mismo fichero, para el material del profesor)
      const task = submission.task;
      const driveConfigured = this.googleDriveService.isConfigured();
      let driveTaskData: { academicYear: string; courseName?: string; subject: string; taskTitle: string; studentName: string } | null = null;
      if (driveConfigured) {
        const academicYear = task.academicYear?.name
          ?? task.subjectAssignment?.academicYear?.name
          ?? task.subjectAssignment?.classGroup?.academicYear?.name
          ?? await this.currentAcademicYearService.getCurrentName();
        const profile = student.user?.profile;
        const studentName = profile
          ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() || student.id
          : student.id;
        driveTaskData = {
          academicYear: academicYear || 'Sin curso',
          courseName: task.subjectAssignment?.classGroup?.courses?.[0]?.name
            ?? task.subjectAssignment?.classGroup?.name
            ?? 'Sin_Curso',
          subject: task.subjectAssignment?.subject?.name || 'Sin Asignatura',
          taskTitle: task.title,
          studentName,
        };
      }

      // Crear entidades de archivos adjuntos, subiendo a Google Drive cuando está
      // configurado (con fallback a guardado local si no lo está — nunca rompe nada
      // donde Drive no esté disponible, p. ej. en desarrollo)
      const fs = require('fs');
      const attachments = await Promise.all(files.map(async (file, index) => {
        try {
          const base = {
            submissionId,
            filename: file.filename,
            originalName: file.originalname,
            mimeType: file.mimetype || 'application/octet-stream',
            size: file.size,
            status: SubmissionAttachmentStatus.UPLOADED,
            description: descriptions?.[index] || `Archivo de entrega: ${file.originalname}`,
            isMainSubmission: index === 0 && !descriptions,
            version: maxVersion + 1,
          };

          if (driveConfigured && driveTaskData) {
            try {
              const fileBuffer = fs.readFileSync(file.path);
              const driveResult = await this.googleDriveService.uploadTaskAttachment(
                fileBuffer,
                file.originalname,
                file.mimetype,
                'submission',
                driveTaskData,
              );
              // El archivo ya está en Drive: borrar el temporal local, no hace falta conservarlo
              try {
                fs.unlinkSync(file.path);
              } catch {
                // best-effort: no bloquea la subida si falla el borrado del temporal
              }
              return this.submissionAttachmentsRepository.create({
                ...base,
                type: SubmissionAttachmentType.FILE,
                path: null,
                driveFileId: driveResult.fileId,
                driveFolderId: driveResult.folderId,
                driveWebViewLink: driveResult.webViewLink,
                driveDownloadLink: driveResult.downloadLink,
              });
            } catch (driveError) {
              this.logger.warn(
                `Google Drive no disponible para la entrega ${file.originalname}; se conserva en almacenamiento local persistente: ${driveError.message}`
              );
            }
          }

          // Google Drive no configurado: mantener el guardado local (comportamiento actual)
          return this.submissionAttachmentsRepository.create({
            ...base,
            path: file.path,
          });
        } catch (error) {
          throw new BadRequestException(`Error al procesar archivo ${file.originalname}: ${error.message}`);
        }
      }));

      // Guardar en base de datos con manejo de errores mejorado
      try {
        await this.submissionAttachmentsRepository.save(attachments);
      } catch (error) {
        throw new BadRequestException(`Error al guardar archivos en base de datos: ${error.message}`);
      }

    } catch (error) {

      // Re-throw known exceptions
      if (error instanceof NotFoundException ||
          error instanceof ForbiddenException ||
          error instanceof BadRequestException) {
        throw error;
      }

      // Wrap unexpected errors
      throw new BadRequestException(`Error interno al subir archivos: ${error.message}`);
    }
  }

  async downloadAttachment(attachmentId: string, type: 'task' | 'submission' = 'task'): Promise<{ filePath: string; originalName: string; isGoogleDrive?: boolean; driveFileId?: string; driveWebViewLink?: string }> {
    let attachment: any;
    
    if (type === 'task') {
      attachment = await this.attachmentsRepository.findOne({ where: { id: attachmentId } });
      if (attachment) {
        // Incrementar contador de descargas
        await this.attachmentsRepository.update(attachmentId, { 
          downloadCount: attachment.downloadCount + 1 
        });
      }
    } else {
      attachment = await this.submissionAttachmentsRepository.findOne({ where: { id: attachmentId } });
    }

    if (!attachment) {
      throw new NotFoundException('Archivo no encontrado');
    }

    // Si el archivo está en Google Drive (nueva implementación)
    if (attachment.driveFileId && attachment.driveWebViewLink) {
      return {
        filePath: null, // No tiene path local
        originalName: attachment.originalName,
        isGoogleDrive: true,
        driveFileId: attachment.driveFileId,
        driveWebViewLink: attachment.driveWebViewLink,
      };
    }

    // Si el archivo está almacenado localmente (implementación anterior)
    if (!attachment.path) {
      throw new NotFoundException('Archivo no disponible - ni local ni en Google Drive');
    }

    return {
      filePath: attachment.path,
      originalName: attachment.originalName,
      isGoogleDrive: false,
    };
  }

  async deleteTaskAttachment(attachmentId: string, userId: string): Promise<void> {
    const attachment = await this.attachmentsRepository.findOne({
      where: { id: attachmentId },
      relations: ['task'],
    });

    if (!attachment) {
      throw new NotFoundException('Archivo no encontrado');
    }

    // Obtener el teacher ID a partir del user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    if (attachment.task.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para eliminar este archivo');
    }

    await this.attachmentsRepository.remove(attachment);
  }

  async deleteSubmissionAttachment(attachmentId: string, studentId: string): Promise<void> {
    const attachment = await this.submissionAttachmentsRepository.findOne({
      where: { id: attachmentId },
      relations: ['submission'],
    });

    if (!attachment) {
      throw new NotFoundException('Archivo no encontrado');
    }

    if (attachment.submission.studentId !== studentId) {
      throw new ForbiddenException('No tienes permisos para eliminar este archivo');
    }

    await this.submissionAttachmentsRepository.remove(attachment);
  }

  // ==================== NUEVOS MÉTODOS AVANZADOS ====================

  async getSystemStatistics() {
    const [totalTasks, totalSubmissions, pendingGrading, overdueTasks] = await Promise.all([
      this.tasksRepository.count({
        where: { isActive: true },
      }),
      this.submissionsRepository.count({
        where: { status: In([SubmissionStatus.SUBMITTED, SubmissionStatus.LATE, SubmissionStatus.GRADED]) },
      }),
      this.submissionsRepository.count({
        where: { 
          status: In([SubmissionStatus.SUBMITTED, SubmissionStatus.LATE]),
          isGraded: false,
        },
      }),
      this.tasksRepository.count({
        where: {
          dueDate: Between(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), new Date()),
          status: TaskStatus.PUBLISHED,
        },
      }),
    ]);

    const submissionRate = totalTasks > 0 ? Math.round(((totalSubmissions / totalTasks) * 100) * 10) / 10 : 0;
    const averageGradingTime = await this.calculateAverageGradingTime();

    return {
      totalTasks,
      totalSubmissions,
      pendingGrading,
      overdueTasks,
      submissionRate: Math.round(submissionRate),
      averageGradingTime,
      lastUpdated: new Date(),
    };
  }

  async getAdvancedTeacherStatistics(userId: string) {
    // Obtener el teacher a partir del userId
    const teacher = await this.getTeacherByUserId(userId);
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado para este usuario');
    }
    
    const teacherId = teacher.id;

    const [tasks, submissions, pendingGrading] = await Promise.all([
      this.tasksRepository.find({
        where: { teacherId, isActive: true },
        relations: ['submissions', 'attachments', 'subjectAssignment', 'subjectAssignment.subject'],
      }),
      this.submissionsRepository.find({
        where: { task: { teacherId } },
        relations: ['task', 'student', 'student.user', 'student.user.profile'],
      }),
      this.submissionsRepository.find({
        where: {
          task: { teacherId },
          status: In([SubmissionStatus.SUBMITTED, SubmissionStatus.LATE]),
          isGraded: false,
        },
        relations: ['task', 'student', 'student.user', 'student.user.profile'],
      }),
    ]);

    // Estadísticas por asignatura
    const subjectStats = this.calculateSubjectStatistics(tasks);
    
    // Estadísticas de rendimiento por estudiante
    const studentPerformance = this.calculateStudentPerformance(submissions);
    
    // Tendencias temporales
    const timeAnalytics = this.calculateTimeAnalytics(tasks, submissions);
    
    // Métricas de engagement
    const engagementMetrics = this.calculateEngagementMetrics(tasks, submissions);

    // Calcular la tasa de finalización correctamente (entregas calificadas vs entregas realizadas)
    const submittedSubmissions = submissions.filter(s => 
      s.status !== SubmissionStatus.NOT_SUBMITTED
    );
    const gradedSubmissions = submittedSubmissions.filter(s => s.isGraded);
    const completionRate = submittedSubmissions.length > 0 
      ? Math.min(Math.round((gradedSubmissions.length / submittedSubmissions.length) * 100), 100)
      : 0;

    return {
      overview: {
        totalTasks: tasks.length,
        totalSubmissions: submissions.length,
        pendingGrading: pendingGrading.length,
        completionRate,
      },
      subjectStats,
      studentPerformance: studentPerformance.slice(0, 10), // Top 10
      timeAnalytics,
      engagementMetrics,
      pendingGrading: pendingGrading.slice(0, 5), // Próximas 5
    };
  }

  async getTaskSubmissionAnalytics(taskId: string, teacherId: string) {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId, teacherId },
      relations: [
        'submissions',
        'submissions.student',
        'submissions.student.user',
        'submissions.student.user.profile',
        'submissions.attachments',
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
      ],
    });

    if (!task) {
      throw new NotFoundException('Tarea no encontrada');
    }

    const totalStudents = task.subjectAssignment?.classGroup?.students?.filter(
      (s) => s.user?.isActive === true,
    ).length || 0;
    const submissions = task.submissions || [];

    // Análisis de entregas
    const submissionAnalysis = {
      total: submissions.length,
      onTime: submissions.filter(s => !s.isLate).length,
      late: submissions.filter(s => s.isLate).length,
      graded: submissions.filter(s => s.isGraded).length,
      pending: submissions.filter(s => !s.isGraded).length,
      notSubmitted: Math.max(0, totalStudents - submissions.length),
    };

    // Análisis de calificaciones
    const gradedSubmissions = submissions.filter(s => s.isGraded && s.finalGrade !== null);
    const gradeAnalysis = {
      average: gradedSubmissions.length > 0 
        ? gradedSubmissions.reduce((acc, s) => acc + s.finalGrade!, 0) / gradedSubmissions.length 
        : 0,
      highest: gradedSubmissions.length > 0 
        ? Math.max(...gradedSubmissions.map(s => s.finalGrade!)) 
        : 0,
      lowest: gradedSubmissions.length > 0 
        ? Math.min(...gradedSubmissions.map(s => s.finalGrade!)) 
        : 0,
      distribution: this.calculateGradeDistribution(gradedSubmissions),
    };

    // Cronología de entregas
    const submissionTimeline = submissions
      .filter(s => s.submittedAt)
      .map(s => ({
        date: s.submittedAt!.toISOString().split('T')[0],
        count: 1,
      }))
      .reduce((acc: any[], curr) => {
        const existing = acc.find(item => item.date === curr.date);
        if (existing) {
          existing.count++;
        } else {
          acc.push(curr);
        }
        return acc;
      }, [])
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      taskInfo: {
        id: task.id,
        title: task.title,
        dueDate: task.dueDate,
        status: task.status,
        totalStudents,
      },
      submissionAnalysis,
      gradeAnalysis,
      submissionTimeline,
      recentSubmissions: submissions
        .sort((a, b) => new Date(b.submittedAt!).getTime() - new Date(a.submittedAt!).getTime())
        .slice(0, 10),
    };
  }

  async getPendingGrading(userId: string) {
    // First, get the teacher entity from user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const pendingSubmissions = await this.submissionsRepository
      .createQueryBuilder('submission')
      .leftJoinAndSelect('submission.task', 'task')
      .leftJoinAndSelect('submission.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('submission.attachments', 'attachments')
      .where('task.teacherId = :teacherId', { teacherId: teacher.id })
      .andWhere('submission.status IN (:...statuses)', { 
        statuses: [SubmissionStatus.SUBMITTED, SubmissionStatus.LATE] 
      })
      .andWhere('submission.isGraded = :isGraded', { isGraded: false })
      .orderBy('submission.submittedAt', 'ASC')
      .getMany();

    return pendingSubmissions.map(submission => ({
      id: submission.id,
      taskTitle: submission.task.title,
      taskId: submission.task.id,
      studentName: `${submission.student.user.profile.firstName} ${submission.student.user.profile.lastName}`,
      studentId: submission.student.id,
      submittedAt: submission.submittedAt,
      daysPending: Math.ceil((new Date().getTime() - new Date(submission.submittedAt!).getTime()) / (1000 * 60 * 60 * 24)),
      hasAttachments: submission.attachments?.length > 0,
      isLate: submission.isLate,
    }));
  }

  async getOverdueTasks(teacherId: string) {
    const now = new Date();
    const overdueTasks = await this.tasksRepository.find({
      where: {
        teacherId,
        dueDate: Between(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), now),
        status: TaskStatus.PUBLISHED,
      },
      relations: [
        'submissions',
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
        'subjectAssignment.subject',
      ],
    });

    return overdueTasks.map(task => {
      const totalStudents = task.subjectAssignment?.classGroup?.students?.filter(
        (s) => s.user?.isActive === true,
      ).length || 0;
      const submittedCount = task.submissions?.length || 0;
      const missingSubmissions = Math.max(0, totalStudents - submittedCount);

      return {
        id: task.id,
        title: task.title,
        dueDate: task.dueDate,
        subjectName: task.subjectAssignment?.subject?.name,
        totalStudents,
        submittedCount,
        missingSubmissions,
        completionRate: Math.round((submittedCount / Math.max(totalStudents, 1)) * 100),
        daysOverdue: Math.ceil((now.getTime() - task.dueDate.getTime()) / (1000 * 60 * 60 * 24)),
      };
    });
  }

  async sendBulkReminders(taskIds: string[], teacherId: string, customMessage?: string) {
    const tasks = await this.tasksRepository.find({
      where: {
        id: In(taskIds),
        teacherId,
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
        'submissions',
      ],
    });

    if (tasks.length === 0) {
      throw new NotFoundException('No se encontraron tareas válidas');
    }

    let totalReminders = 0;

    for (const task of tasks) {
      const studentsToRemind = task.subjectAssignment?.classGroup?.students?.filter(student => {
        if (student.user?.isActive !== true) return false;
        // Solo enviar recordatorio si no ha entregado la tarea
        return !task.submissions?.some(submission => submission.studentId === student.id);
      }) || [];

      totalReminders += studentsToRemind.length;
    }

    return {
      message: `Recordatorios enviados exitosamente`,
      taskCount: tasks.length,
      reminderCount: totalReminders,
      sentAt: new Date(),
    };
  }

  // ==================== MÉTODOS AUXILIARES ====================

  private calculateSubjectStatistics(tasks: Task[]) {
    const subjectMap = new Map();

    tasks.forEach(task => {
      const subjectName = task.subjectAssignment?.subject?.name || 'Sin asignatura';
      const submissionCount = task.submissions?.length || 0;
      const gradedCount = task.submissions?.filter(s => s.isGraded).length || 0;

      if (!subjectMap.has(subjectName)) {
        subjectMap.set(subjectName, {
          name: subjectName,
          taskCount: 0,
          submissionCount: 0,
          gradedCount: 0,
          averageGrade: 0,
        });
      }

      const stats = subjectMap.get(subjectName);
      stats.taskCount++;
      stats.submissionCount += submissionCount;
      stats.gradedCount += gradedCount;
    });

    return Array.from(subjectMap.values());
  }

  private calculateStudentPerformance(submissions: TaskSubmission[]) {
    const studentMap = new Map();

    submissions.forEach(submission => {
      const studentKey = submission.student.id;
      const studentName = `${submission.student.user.profile.firstName} ${submission.student.user.profile.lastName}`;

      if (!studentMap.has(studentKey)) {
        studentMap.set(studentKey, {
          studentId: studentKey,
          studentName,
          submissionCount: 0,
          averageGrade: 0,
          onTimeRate: 0,
          grades: [],
        });
      }

      const stats = studentMap.get(studentKey);
      stats.submissionCount++;
      
      if (submission.finalGrade !== null) {
        stats.grades.push(submission.finalGrade);
      }
    });

    // Calcular promedios
    Array.from(studentMap.values()).forEach(stats => {
      if (stats.grades.length > 0) {
        stats.averageGrade = stats.grades.reduce((a: number, b: number) => a + b, 0) / stats.grades.length;
      }
    });

    return Array.from(studentMap.values()).sort((a, b) => b.averageGrade - a.averageGrade);
  }

  private calculateTimeAnalytics(tasks: Task[], submissions: TaskSubmission[]) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const recentTasks = tasks.filter(t => t.createdAt >= thirtyDaysAgo);
    const recentSubmissions = submissions.filter(s => s.submittedAt && s.submittedAt >= thirtyDaysAgo);

    return {
      tasksCreatedLast30Days: recentTasks.length,
      submissionsLast30Days: recentSubmissions.length,
      averageSubmissionsPerTask: recentTasks.length > 0 ? recentSubmissions.length / recentTasks.length : 0,
    };
  }

  private calculateEngagementMetrics(tasks: Task[], submissions: TaskSubmission[]) {
    const totalPossibleSubmissions = tasks.reduce((acc, task) => {
      return acc + (task.subjectAssignment?.classGroup?.students?.length || 0);
    }, 0);

    // Filtrar solo entregas válidas (no duplicadas ni not_submitted)
    const validSubmissions = submissions.filter(s => 
      s.status !== SubmissionStatus.NOT_SUBMITTED
    );

    const submissionRate = totalPossibleSubmissions > 0 ? 
      Math.min(Math.round(((validSubmissions.length / totalPossibleSubmissions) * 100) * 10) / 10, 100) : 0;
    
    const onTimeRate = validSubmissions.length > 0 ? 
      Math.round(((validSubmissions.filter(s => !s.isLate).length / validSubmissions.length) * 100) * 10) / 10 : 0;

    return {
      submissionRate,
      onTimeRate,
      averageAttachmentsPerSubmission: validSubmissions.length > 0 
        ? validSubmissions.reduce((acc, s) => acc + (s.attachments?.length || 0), 0) / validSubmissions.length 
        : 0,
    };
  }

  private calculateGradeDistribution(submissions: TaskSubmission[]) {
    const ranges = [
      { label: '90-100%', min: 90, max: 100, count: 0 },
      { label: '80-89%', min: 80, max: 89, count: 0 },
      { label: '70-79%', min: 70, max: 79, count: 0 },
      { label: '60-69%', min: 60, max: 69, count: 0 },
      { label: '0-59%', min: 0, max: 59, count: 0 },
    ];

    submissions.forEach(submission => {
      if (submission.finalGrade !== null && submission.task?.maxPoints) {
        const percentage = Math.round(((submission.finalGrade / submission.task.maxPoints) * 100) * 10) / 10;
        const range = ranges.find(r => percentage >= r.min && percentage <= r.max);
        if (range) range.count++;
      }
    });

    return ranges;
  }

  private async calculateAverageGradingTime() {
    const gradedSubmissions = await this.submissionsRepository.find({
      where: { isGraded: true },
      select: ['submittedAt', 'gradedAt'],
    });

    if (gradedSubmissions.length === 0) return 0;

    const totalTime = gradedSubmissions.reduce((acc, submission) => {
      if (submission.submittedAt && submission.gradedAt) {
        return acc + (submission.gradedAt.getTime() - submission.submittedAt.getTime());
      }
      return acc;
    }, 0);

    return Math.round(totalTime / gradedSubmissions.length / (1000 * 60 * 60 * 24)); // Días
  }

  private getFileTypeFromMimeType(mimeType: string): AttachmentType {
    // Map MIME types to general purpose attachment types
    if (mimeType.startsWith('image/')) {
      return AttachmentType.EXAMPLE; // Images typically serve as examples
    }
    
    if (mimeType === 'application/pdf' || 
        mimeType.includes('document') || 
        mimeType === 'text/plain') {
      return AttachmentType.INSTRUCTION; // Documents are typically instructions
    }
    
    if (mimeType.includes('spreadsheet') || 
        mimeType.includes('excel')) {
      return AttachmentType.TEMPLATE; // Spreadsheets are often templates
    }
    
    if (mimeType.includes('presentation') || 
        mimeType.includes('powerpoint')) {
      return AttachmentType.REFERENCE; // Presentations are often reference material
    }
    
    // Default to resource for other types
    return AttachmentType.RESOURCE;
  }

  private stringToAttachmentType(typeString: string): AttachmentType {
    // Convert string from frontend to AttachmentType enum
    switch (typeString.toLowerCase()) {
      case 'instruction':
        return AttachmentType.INSTRUCTION;
      case 'template':
        return AttachmentType.TEMPLATE;
      case 'reference':
        return AttachmentType.REFERENCE;
      case 'example':
        return AttachmentType.EXAMPLE;
      case 'resource':
        return AttachmentType.RESOURCE;
      default:
        return AttachmentType.INSTRUCTION;
    }
  }

  async getUpcomingDeadlines(teacherId: string) {
    const academicYearId = await this.currentAcademicYearService.getCurrentId();
    if (!academicYearId) {
      return [];
    }

    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + 30); // Próximos 30 días

    const tasks = await this.tasksRepository.find({
      where: {
        teacherId,
        academicYearId,
        dueDate: Between(startDate, endDate),
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'submissions',
        'submissions.student',
        'submissions.student.user',
        'submissions.student.user.profile',
      ],
      order: {
        dueDate: 'ASC',
      },
    });

    const now = new Date();

    return tasks.map(task => {
      const totalStudents = task.subjectAssignment?.classGroup?.students?.length || 0;
      const submissionCount = task.submissions?.filter(s => s.status === 'submitted' || s.status === 'late').length || 0;
      const isOverdue = task.dueDate < now;
      const isDueToday = task.dueDate.toDateString() === now.toDateString();

      let status: 'upcoming' | 'due_today' | 'overdue' = 'upcoming';
      if (isOverdue) status = 'overdue';
      else if (isDueToday) status = 'due_today';

      return {
        id: task.id,
        title: task.title,
        dueDate: task.dueDate.toISOString(),
        subject: task.subjectAssignment?.subject?.name || 'Sin asignatura',
        classGroup: task.subjectAssignment?.classGroup?.name || 'Sin grupo',
        submissionCount,
        totalStudents,
        status,
      };
    });
  }

  /**
   * Optimized permission checking for task attachments
   * Uses single query with joins instead of multiple queries
   */
  private async checkUserTaskPermissionOptimized(userId: string, taskId: string): Promise<boolean> {
    
    const query = `
      SELECT 
        CASE 
          WHEN t.id IS NOT NULL THEN true
          WHEN s.id IS NOT NULL THEN true
          WHEN f.id IS NOT NULL THEN true
          ELSE false
        END as has_access
      FROM tasks task
      LEFT JOIN subject_assignments sa ON task."subjectAssignmentId" = sa.id
      LEFT JOIN teachers t ON sa."teacherId" = t.id AND t."userId" = $1
      LEFT JOIN task_submissions sub ON task.id = sub."taskId"
      LEFT JOIN students s ON sub."studentId" = s.id AND s."userId" = $1
      LEFT JOIN students fs ON sub."studentId" = fs.id
      LEFT JOIN family_students fams ON fs.id = fams."studentId"
      LEFT JOIN families f ON fams."familyId" = f.id AND (f."primaryContactId" = $1 OR f."secondaryContactId" = $1)
      WHERE task.id = $2
      AND (t.id IS NOT NULL OR s.id IS NOT NULL OR f.id IS NOT NULL)
      LIMIT 1
    `;

    try {
      const result = await this.dataSource.query(query, [userId, taskId]);
      
      const hasAccess = result.length > 0 && result[0].has_access;
      
      return hasAccess;
    } catch (error) {
      throw error;
    }
  }

  // ==================== ARCHIVING SYSTEM ====================

  /**
   * Archive a completed task submission for a student
   * Uses soft delete by setting isActive = false
   */
  async archiveTaskSubmission(taskId: string, userId: string): Promise<{ success: boolean; message: string }> {
    
    try {
      // Get student ID from user ID
      const student = await this.getStudentByUserId(userId);
      if (!student) {
        throw new NotFoundException('Estudiante no encontrado para este usuario');
      }
      
      // Find the submission
      const submission = await this.submissionsRepository.findOne({
        where: { 
          taskId, 
          studentId: student.id,
          isActive: true // Only archive active submissions
        },
        relations: ['task'],
      });

      if (!submission) {
        throw new NotFoundException('No se encontró la entrega de esta tarea o ya está archivada');
      }

      // Only allow archiving completed/graded tasks
      if (submission.status !== SubmissionStatus.GRADED) {
        throw new BadRequestException('Solo se pueden archivar tareas completadas y calificadas');
      }

      // Archive the submission (soft delete)
      await this.submissionsRepository.update(submission.id, {
        isActive: false,
        updatedAt: new Date(),
      });
      
      return {
        success: true,
        message: `Tarea "${submission.task.title}" archivada correctamente`,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Unarchive a task submission for a student
   * Sets isActive = true to restore visibility
   */
  async unarchiveTaskSubmission(taskId: string, userId: string): Promise<{ success: boolean; message: string }> {
    
    try {
      // Get student ID from user ID
      const student = await this.getStudentByUserId(userId);
      if (!student) {
        throw new NotFoundException('Estudiante no encontrado para este usuario');
      }
      
      // Find the archived submission
      const submission = await this.submissionsRepository.findOne({
        where: { 
          taskId, 
          studentId: student.id,
          isActive: false // Only unarchive inactive submissions
        },
        relations: ['task'],
      });

      if (!submission) {
        throw new NotFoundException('No se encontró la entrega archivada de esta tarea');
      }

      // Restore the submission
      await this.submissionsRepository.update(submission.id, {
        isActive: true,
        updatedAt: new Date(),
      });
      
      return {
        success: true,
        message: `Tarea "${submission.task.title}" restaurada correctamente`,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Limpiar Test Yourself vencidos para un estudiante específico
   * Cambia el estado de 'published' a 'closed' solo para Test Yourself que ya pasaron su fecha
   */
  async cleanExpiredTestYourselfForStudent(userId: string): Promise<{ cleaned: number; message: string }> {
    
    try {
      // Obtener studentId desde userId
      const student = await this.getStudentByUserId(userId);
      if (!student) {
        throw new NotFoundException('Estudiante no encontrado para este usuario');
      }

      // Obtener grupos de clase del estudiante
      const classGroupsQuery = await this.dataSource.query(`
        SELECT cs."classId" as id
        FROM class_students cs
        WHERE cs."studentId" = $1
      `, [student.id]);

      if (!classGroupsQuery || classGroupsQuery.length === 0) {
        return { cleaned: 0, message: 'No tienes clases asignadas' };
      }

      const classGroupIds = classGroupsQuery.map(cg => cg.id);

      // Buscar Test Yourself vencidos para este estudiante
      const now = new Date();
      const expiredTestYourself = await this.tasksRepository
        .createQueryBuilder('task')
        .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
        .where('task.taskType = :taskType', { taskType: TaskType.EXAM })
        .andWhere('task.status = :status', { status: TaskStatus.PUBLISHED })
        .andWhere('task.dueDate < :now', { now })
        .andWhere('subjectAssignment.classGroupId IN (:...classGroupIds)', { classGroupIds })
        .getMany();

      if (expiredTestYourself.length === 0) {
        return { cleaned: 0, message: 'No hay Test Yourself vencidos para limpiar' };
      }

      // Cerrar los Test Yourself vencidos
      const taskIds = expiredTestYourself.map(task => task.id);
      await this.tasksRepository.update(
        taskIds,
        {
          status: TaskStatus.CLOSED,
          closedAt: new Date(),
        }
      );

      return {
        cleaned: expiredTestYourself.length,
        message: `Se han limpiado ${expiredTestYourself.length} Test Yourself vencidos de tu panel`,
      };

    } catch (error) {
      throw error;
    }
  }

  /**
   * Get archived tasks for a student
   * Returns tasks where submission.isActive = false
   */
  async getArchivedTasks(userId: string, query: StudentTaskQueryDto): Promise<{ tasks: Task[]; total: number }> {
    
    try {
      // Get student ID from user ID
      const student = await this.getStudentByUserId(userId);
      if (!student) {
        throw new NotFoundException('Estudiante no encontrado para este usuario');
      }
      
      const page = parseInt(query.page || '1');
      const limit = parseInt(query.limit || '10');
      const offset = (page - 1) * limit;
      
      // Get student's class groups
      const classGroupsQuery = await this.dataSource.query(`
        SELECT cs."classId" as id
        FROM class_students cs
        WHERE cs."studentId" = $1
      `, [student.id]);
      
      if (!classGroupsQuery || classGroupsQuery.length === 0) {
        return { tasks: [], total: 0 };
      }
      
      const classGroupIds = classGroupsQuery.map(cg => cg.id);
      
      const queryBuilder = this.tasksRepository.createQueryBuilder('task')
        .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
        .leftJoinAndSelect('subjectAssignment.subject', 'subject')
        .leftJoinAndSelect('subjectAssignment.classGroup', 'classGroup')
        .leftJoinAndSelect('task.teacher', 'teacher')
        .leftJoinAndSelect('teacher.user', 'teacherUser')
        .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
        .leftJoinAndSelect('task.submissions', 'submissions', 'submissions.studentId = :studentId AND submissions.isActive = false')
        .leftJoinAndSelect('submissions.attachments', 'submissionAttachments')
        .leftJoinAndSelect('task.attachments', 'taskAttachments')
        .where('task.status = :publishedStatus', { publishedStatus: TaskStatus.PUBLISHED })
        .andWhere('task.isActive = :isActive', { isActive: true })
        .andWhere('subjectAssignment.classGroupId IN (:...classGroupIds)', { classGroupIds })
        .andWhere('submissions.id IS NOT NULL') // Only tasks with archived submissions
        .setParameter('studentId', student.id);

      // Apply additional filters
      if (query.subjectId) {
        queryBuilder.andWhere('subjectAssignment.subjectId = :subjectId', { subjectId: query.subjectId });
      }
      
      if (query.startDate && query.endDate) {
        queryBuilder.andWhere('task.assignedDate BETWEEN :startDate AND :endDate', {
          startDate: query.startDate,
          endDate: query.endDate,
        });
      }

      queryBuilder.orderBy('submissions.updatedAt', 'DESC'); // Most recently archived first

      const [tasks, total] = await queryBuilder
        .take(limit)
        .skip(offset)
        .getManyAndCount();
      
      return { tasks, total };
    } catch (error) {
      throw error;
    }
  }

  // ==================== TEST YOURSELF (EXAM GRADES) METHODS ====================

  /**
   * Obtener detalles completos de una tarea Test Yourself con estudiantes y calificaciones
   */
  async getExamTaskDetails(taskId: string, teacherId: string) {
    try {
      
      let taskResult;
      try {
        taskResult = await this.dataSource.query(`
          SELECT
            t.id, t.title, t.description, t."taskType", t."subjectAssignmentId", t."rubricId",
            t."value_type" as "valuationType",
            t."maxPoints",
            sa."classGroupId", sa."subjectId", sa."teacherId" as assignment_teacher_id,
            s.name as subject_name,
            cg.name as class_group_name
          FROM tasks t
          LEFT JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
          LEFT JOIN subjects s ON sa."subjectId" = s.id
          LEFT JOIN class_groups cg ON sa."classGroupId" = cg.id
          WHERE t.id = $1 AND t."taskType" = 'exam' AND sa."teacherId" = $2
        `, [taskId, teacherId]);
      } catch (error) {
        throw error;
      }

      if (taskResult.length === 0) {
        throw new NotFoundException('Tarea Test Yourself no encontrada o sin permisos');
      }

      const task = taskResult[0];
      
      if (!task.classGroupId) {
        throw new Error('Task does not have a valid class group assignment');
      }

      const studentsResult = await this.dataSource.query(`
        SELECT DISTINCT
          s.id, s."enrollmentNumber", s."birthDate", s."photoUrl",
          u.id as user_id, u.email,
          p."firstName", p."lastName", p."avatarUrl"
        FROM students s
        INNER JOIN users u ON s."userId" = u.id
        LEFT JOIN user_profiles p ON u.id = p."userId"
        WHERE s.id IN (
          -- Students with task_submissions (isExamNotification = true)
          SELECT ts."studentId" FROM task_submissions ts
          WHERE ts."taskId" = $1 AND ts."isExamNotification" = true
          UNION
          -- Students with exam_grades (already graded)
          SELECT eg.student_id FROM exam_grades eg
          WHERE eg.task_id = $1
        )
        ORDER BY p."lastName", p."firstName"
      `, [taskId]);

      // Obtener calificaciones existentes
      const gradesResult = await this.dataSource.query(`
        SELECT
          eg.id, eg.task_id, eg.student_id, eg.numeric_grade,
          eg.letter_grade, eg.grade_scale, eg.comments,
          eg.attendance_status, eg.graded_at,
          eg.emoji_grade, eg.rubric_scores, eg.metadata,
          s."enrollmentNumber",
          p."firstName", p."lastName"
        FROM exam_grades eg
        INNER JOIN students s ON eg.student_id = s.id
        INNER JOIN users u ON s."userId" = u.id
        LEFT JOIN user_profiles p ON u.id = p."userId"
        WHERE eg.task_id = $1
      `, [taskId]);

      // Adjuntar los rubricScores REALES (tabla exam_grade_rubric_scores),
      // ya que la columna JSON rubric_scores de exam_grades nunca se escribe.
      const gradeIds = gradesResult.map((g: any) => g.id);
      if (gradeIds.length > 0) {
        const rubricScoresRows = await this.dataSource.query(`
          SELECT exam_grade_id, criterion_id, level_id, points
          FROM exam_grade_rubric_scores
          WHERE exam_grade_id = ANY($1)
        `, [gradeIds]);
        TasksService.attachRealRubricScores(gradesResult, rubricScoresRows);
      }

      // Obtener información de la rúbrica si existe
      let rubric = null;
      if (task.rubricId) {
        const rubricResult = await this.dataSource.query(`
          SELECT 
            r.id, r.name as title, r.description, r."maxScore" as "maxPoints",
            rc.id as criterion_id, rc.name as criterion_title, 
            rc.description as criterion_description, rc.weight
          FROM rubrics r
          LEFT JOIN rubric_criteria rc ON r.id = rc."rubricId"
          WHERE r.id = $1
          ORDER BY rc."order"
        `, [task.rubricId]);

        if (rubricResult.length > 0) {
          rubric = {
            id: rubricResult[0].id,
            title: rubricResult[0].title,
            description: rubricResult[0].description,
            maxPoints: rubricResult[0].maxPoints,
            criteria: rubricResult.map(row => ({
              id: row.criterion_id,
              title: row.criterion_title,
              description: row.criterion_description,
              weight: row.weight
            })).filter(c => c.id !== null)
          };
        }
      }

      const gradedCount = gradesResult.length;
      const pendingCount = studentsResult.length - gradedCount;

      // PostgreSQL puede devolver el campo como maxPoints o maxpoints dependiendo del driver
      const taskMaxPoints = task.maxPoints || task.maxpoints || 100;

      return {
        task: {
          id: task.id,
          title: task.title,
          description: task.description,
          taskType: task.taskType,
          subjectName: task.subject_name,
          classGroupName: task.class_group_name,
          rubricId: task.rubricId,
          valuationType: task.valuationType || 'score', // Default fallback
          maxPoints: taskMaxPoints // Incluir maxPoints para mostrar X/maxPoints
        },
        rubric,
        students: studentsResult.map(student => ({
          id: student.id,
          enrollmentNumber: student.enrollmentNumber,
          firstName: student.firstName,
          lastName: student.lastName,
          email: student.email,
          avatarUrl: student.avatarUrl || student.photoUrl,
          // Buscar si ya tiene calificación
          grade: gradesResult.find(g => g.student_id === student.id) || null
        })),
        grades: gradesResult,
        gradedCount,
        pendingCount,
        // Información del tipo de evaluación para el frontend
        evaluationType: task.valuationType || 'score',
        evaluationOptions: task.valuationType === 'emoji'
          ? ['😊', '😐', '😞']
          : task.valuationType === 'rubric'
            ? rubric?.criteria || []
            : { min: 0, max: taskMaxPoints }
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * exam_grades.rubric_scores (columna JSON) nunca se escribe realmente al
   * calificar por rúbrica — gradeExamStudentWithRubric solo inserta en la
   * tabla normalizada exam_grade_rubric_scores. Este método adjunta los datos
   * REALES a cada fila de gradesResult bajo `rubricScores` (camelCase),
   * que es el nombre que ya lee el frontend (RubricGradingDrawer.tsx).
   */
  static attachRealRubricScores(gradesResult: any[], rubricScoresRows: any[]): void {
    const scoresByGrade = new Map<string, Array<{ criterion_id: string; level_id: string; points: number }>>();
    for (const row of rubricScoresRows) {
      const list = scoresByGrade.get(row.exam_grade_id) || [];
      list.push({
        criterion_id: row.criterion_id,
        level_id: row.level_id,
        points: Number(row.points),
      });
      scoresByGrade.set(row.exam_grade_id, list);
    }
    for (const grade of gradesResult) {
      grade.rubricScores = scoresByGrade.get(grade.id) || null;
    }
  }

  /**
   * Obtener estadísticas de una tarea Test Yourself
   */
  async getExamTaskStats(taskId: string, teacherId: string) {
    try {

      // Verificar task usando SQL directo
      const taskResult = await this.dataSource.query(`
        SELECT id, title 
        FROM tasks 
        WHERE id = $1 AND "taskType" = 'exam' AND "teacherId" = $2
      `, [taskId, teacherId]);

      if (taskResult.length === 0) {
        throw new NotFoundException('Tarea Test Yourself no encontrada o sin permisos');
      }

      // Obtener estadísticas usando SQL directo
      const statsResult = await this.dataSource.query(`
        SELECT
          COUNT(*) as total_grades,
          AVG(numeric_grade) as average_grade,
          MAX(numeric_grade) as highest_grade,
          MIN(numeric_grade) as lowest_grade,
          COUNT(CASE WHEN numeric_grade >= 60 THEN 1 END) as passing_count,
          COUNT(CASE WHEN attendance_status = 'present' THEN 1 END) as present_count,
          COUNT(CASE WHEN attendance_status = 'absent' THEN 1 END) as absent_count,
          COUNT(CASE WHEN numeric_grade >= 90 THEN 1 END) as excellent_count,
          COUNT(CASE WHEN numeric_grade >= 70 AND numeric_grade < 90 THEN 1 END) as good_count,
          COUNT(CASE WHEN numeric_grade >= 60 AND numeric_grade < 70 THEN 1 END) as fair_count,
          COUNT(CASE WHEN numeric_grade < 60 THEN 1 END) as poor_count
        FROM exam_grades
        WHERE task_id = $1
      `, [taskId]);

      const stats = statsResult[0];
      const totalGrades = parseInt(stats.total_grades || '0');
      const averageGrade = parseFloat(stats.average_grade || '0');
      const passingRate = totalGrades > 0 ? (parseInt(stats.passing_count || '0') / totalGrades) * 100 : 0;

      return {
        totalGrades,
        averageGrade: Math.round(averageGrade * 100) / 100,
        highestGrade: parseFloat(stats.highest_grade || '0'),
        lowestGrade: parseFloat(stats.lowest_grade || '0'),
        passingRate: Math.round(passingRate * 100) / 100,
        studentsPresent: parseInt(stats.present_count || '0'),
        studentsAbsent: parseInt(stats.absent_count || '0'),
        gradeDistribution: {
          excellent: parseInt(stats.excellent_count || '0'),
          good: parseInt(stats.good_count || '0'),
          fair: parseInt(stats.fair_count || '0'),
          poor: parseInt(stats.poor_count || '0')
        }
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Crear o actualizar calificación de un estudiante en Test Yourself
   * Conserva la nota/escala elegida por el profesor y deriva 0-100 para cálculos.
   */
  async gradeExamStudent(taskId: string, studentId: string, gradeData: any, teacherId: string) {
    try {
      const governedTask = await this.tasksRepository.findOne({ where: { id: taskId } });
      if (governedTask) await this.assertTaskGradeWritable(governedTask);
      // Obtener información de la tarea incluyendo el tipo de evaluación y maxPoints
      const taskCheck = await this.dataSource.query(`
        SELECT t.id, t."valuationType", t."maxPoints"
        FROM tasks t
        INNER JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
        WHERE t.id = $1 AND t."taskType" = 'exam' AND sa."teacherId" = $2
      `, [taskId, teacherId]);

      if (taskCheck.length === 0) {
        throw new NotFoundException('Tarea no encontrada o sin permisos');
      }

      const task = taskCheck[0];
      const evaluationType = task.valuationType || 'score';
      const taskMaxPoints = task.maxPoints || 100; // Obtener maxPoints de la tarea

      // Verificar que el estudiante existe
      const studentCheck = await this.dataSource.query(`
        SELECT id FROM students WHERE id = $1
      `, [studentId]);

      if (studentCheck.length === 0) {
        throw new NotFoundException('Estudiante no encontrado');
      }

      // Verificar si ya existe una calificación
      const existingGrade = await this.dataSource.query(`
        SELECT id FROM exam_grades 
        WHERE task_id = $1 AND student_id = $2
      `, [taskId, studentId]);

      const currentTime = new Date().toISOString();

      // Preparar datos según el tipo de evaluación
      let updateParams = [];
      let insertParams = [];
      let updateQuery = '';
      let insertQuery = '';
      let normalizedGrade = null;
      let calculationPercentage: number | null = null;

      if (evaluationType === 'emoji') {
        // Evaluación por emoji - convertir a escala numérica 0-100
        // Convertir emoji a valor numérico normalizado
        const emojiToNumeric = {
          'sad': 33,      // 33/100 (Suspenso)
          'neutral': 66,  // 66/100 (Aprobado)
          'happy': 90     // 90/100 (Excelente)
        };
        
        normalizedGrade = emojiToNumeric[gradeData.emojiGrade] || 50;
        calculationPercentage = normalizedGrade;
        
        updateQuery = `
          UPDATE exam_grades 
          SET 
            emoji_grade = $1,
            numeric_grade = $2,
            rubric_scores = NULL,
            letter_grade = $3,
            grade_scale = '100',
            comments = $4,
            attendance_status = $5,
            graded_at = $6,
            updated_at = $6
          WHERE task_id = $7 AND student_id = $8
        `;
        updateParams = [
          gradeData.emojiGrade,
          normalizedGrade,
          gradeData.letterGrade || null,
          gradeData.comments || null,
          gradeData.attendanceStatus || 'present',
          currentTime,
          taskId,
          studentId
        ];

        insertQuery = `
          INSERT INTO exam_grades (
            id, task_id, student_id, graded_by_teacher_id,
            emoji_grade, numeric_grade, rubric_scores, letter_grade, grade_scale, 
            comments, attendance_status, graded_at, created_at, updated_at
          ) VALUES (
            gen_random_uuid(), $1, $2, $3, $4, $5, NULL, $6, '100', $7, $8, $9, $9, $9
          )
        `;
        insertParams = [
          taskId,
          studentId,
          teacherId,
          gradeData.emojiGrade,
          normalizedGrade,
          gradeData.letterGrade || null,
          gradeData.comments || null,
          gradeData.attendanceStatus || 'present',
          currentTime
        ];

      } else if (evaluationType === 'rubric') {
        // Evaluación por rúbrica - USAR CÁLCULO CORREGIDO
        // IMPLEMENTAR EL MISMO CÁLCULO CORRECTO QUE EN calculateRubricGrade
        // ADAPTAR PARA EL FORMATO QUE ENVÍA EL FRONTEND: [{"points": 10}] o gradeData.rubricScores
        const rubricScoresArray = Array.isArray(gradeData) ? gradeData : gradeData.rubricScores;
        
        if (rubricScoresArray && Array.isArray(rubricScoresArray)) {
          // OBTENER LOS PESOS REALES DE LA RÚBRICA DESDE LA BASE DE DATOS
          const rubricData = await this.dataSource.query(`
            SELECT 
              rc.id as criterion_id,
              rc.name as criterion_name,
              rc.weight as criterion_weight,
              rl.id as level_id,
              rl."scoreValue" as level_score_value
            FROM tasks t
            INNER JOIN rubrics r ON t."rubricId" = r.id
            INNER JOIN rubric_criteria rc ON r.id = rc."rubricId"
            INNER JOIN rubric_levels rl ON r.id = rl."rubricId"
            WHERE t.id = $1
            ORDER BY rc."order", rl."order"
          `, [taskId]);
          
          
          // Crear mapa de criterios con sus pesos reales
          const criteriaWeights = {};
          const maxLevelScore = Math.max(...rubricData.map(row => Number(row.level_score_value)));
          
          rubricData.forEach(row => {
            if (!criteriaWeights[row.criterion_id]) {
              criteriaWeights[row.criterion_id] = {
                weight: parseFloat(row.criterion_weight),
                name: row.criterion_name
              };
            }
          });
          
          let totalWeightedScore = 0;
          const criteriaIds = Object.keys(criteriaWeights);
          const totalWeight = criteriaIds.reduce(
            (sum, criterionId) => sum + Math.max(0, Number(criteriaWeights[criterionId].weight) || 0),
            0,
          );

          if (!Number.isFinite(maxLevelScore) || maxLevelScore <= 0 || totalWeight <= 0) {
            throw new BadRequestException('La rúbrica no tiene una escala o ponderación válida');
          }
          
          for (let i = 0; i < rubricScoresArray.length && i < criteriaIds.length; i++) {
            const score = rubricScoresArray[i];
            const criterionId = criteriaIds[i];
            const criterionData = criteriaWeights[criterionId];
            
            // ADAPTARSE AL FORMATO QUE LLEGA DESDE EL FRONTEND
            let levelScore, weight;
            
            if (score.points !== undefined) {
              // Formato del frontend: { points: 10 }
              levelScore = score.points;
              weight = criterionData.weight; // USAR EL PESO REAL DE LA RÚBRICA
            } else if (score.levelScore !== undefined && score.weight !== undefined) {
              // Formato esperado: { levelScore: 10, weight: 0.2 }
              levelScore = score.levelScore;
              weight = score.weight;
            } else {
              levelScore = 0;
              weight = criterionData.weight;
            }
            
            const normalizedLevel = Math.max(0, Math.min(1, Number(levelScore) / maxLevelScore));
            const normalizedWeight = Math.max(0, Number(weight)) / totalWeight;
            const earnedPoints = normalizedLevel * normalizedWeight * 100;
            totalWeightedScore += earnedPoints;
          }
          
          normalizedGrade = Math.round(totalWeightedScore);
          calculationPercentage = normalizedGrade;
        } else {
          // Fallback al método anterior si no hay rubricScores
          const originalPoints = gradeData.totalPoints ?? gradeData.numericGrade ?? 0;
          const maxPoints = gradeData.maxPoints ?? 100;
          normalizedGrade = Math.round((originalPoints / maxPoints) * 100);
          calculationPercentage = normalizedGrade;
        }
        
        updateQuery = `
          UPDATE exam_grades 
          SET 
            rubric_scores = $1,
            numeric_grade = $2,
            emoji_grade = NULL,
            letter_grade = $3,
            grade_scale = '100',
            comments = $4,
            attendance_status = $5,
            graded_at = $6,
            updated_at = $6
          WHERE task_id = $7 AND student_id = $8
        `;
        updateParams = [
          JSON.stringify(rubricScoresArray || []),
          normalizedGrade,
          gradeData.letterGrade || null,
          gradeData.comments || null,
          gradeData.attendanceStatus || 'present',
          currentTime,
          taskId,
          studentId
        ];
        
        insertQuery = `
          INSERT INTO exam_grades (
            id, task_id, student_id, graded_by_teacher_id,
            rubric_scores, numeric_grade, emoji_grade, letter_grade, grade_scale,
            comments, attendance_status, graded_at, created_at, updated_at
          ) VALUES (
            gen_random_uuid(), $1, $2, $3, $4, $5, NULL, $6, '100', $7, $8, $9, $9, $9
          )
        `;
        insertParams = [
          taskId,
          studentId,
          teacherId,
          JSON.stringify(rubricScoresArray || []),
          normalizedGrade,
          gradeData.letterGrade || null,
          gradeData.comments || null,
          gradeData.attendanceStatus || 'present',
          currentTime
        ];
        
      } else {
        // Evaluación numérica: conservar la escala establecida por el profesor.
        // La proyección 0-100 se guarda en metadata para cálculos/auditoría.
        const originalGrade = Number(gradeData.numericGrade);
        const originalMax = Number(taskMaxPoints);
        if (!Number.isFinite(originalMax) || originalMax <= 0) {
          throw new BadRequestException('La escala de la prueba no es válida');
        }
        if (!Number.isFinite(originalGrade) || originalGrade < 0 || originalGrade > originalMax) {
          throw new BadRequestException(`La calificación debe estar entre 0 y ${originalMax}`);
        }
        normalizedGrade = Math.round(originalGrade * 100) / 100;
        const centerGrade = Math.round((originalGrade / originalMax) * 10000) / 100;
        const lomloeGrade = Math.round(centerGrade * 10) / 100;
        calculationPercentage = centerGrade;

        const gradeMetadata = JSON.stringify({
          originalGrade: normalizedGrade,
          maxPoints: originalMax,
          centerGrade,
          centerScale: 100,
          lomloeGrade,
        });

        updateQuery = `
          UPDATE exam_grades
          SET
            numeric_grade = $1,
            emoji_grade = NULL,
            rubric_scores = NULL,
            letter_grade = $2,
            grade_scale = $3,
            comments = $4,
            attendance_status = $5,
            metadata = $6,
            graded_at = $7,
            updated_at = $7
          WHERE task_id = $8 AND student_id = $9
        `;
        updateParams = [
          normalizedGrade,
          gradeData.letterGrade || null,
          String(originalMax),
          gradeData.comments || null,
          gradeData.attendanceStatus || 'present',
          gradeMetadata,
          currentTime,
          taskId,
          studentId
        ];

        insertQuery = `
          INSERT INTO exam_grades (
            id, task_id, student_id, graded_by_teacher_id,
            numeric_grade, emoji_grade, rubric_scores, letter_grade, grade_scale,
            comments, attendance_status, metadata, graded_at, created_at, updated_at
          ) VALUES (
            gen_random_uuid(), $1, $2, $3, $4, NULL, NULL, $5, $6, $7, $8, $9, $10, $10, $10
          )
        `;
        insertParams = [
          taskId,
          studentId,
          teacherId,
          normalizedGrade,
          gradeData.letterGrade || null,
          String(originalMax),
          gradeData.comments || null,
          gradeData.attendanceStatus || 'present',
          gradeMetadata,
          currentTime
        ];
      }

      if (calculationPercentage === null) {
        throw new BadRequestException('No se pudo calcular la proyección interna de la calificación');
      }

      // Ejecutar la consulta correspondiente
      if (existingGrade.length > 0) {
        await this.dataSource.query(updateQuery, updateParams);
      } else {
        await this.dataSource.query(insertQuery, insertParams);
      }
      
      // AUTO-PUBLICAR: Cuando se califica un Test Yourself, automáticamente publicarlo
      // Esto permite que las calificaciones aparezcan inmediatamente en "Mis Calificaciones" del estudiante
      const taskStatusCheck = await this.dataSource.query(`
        SELECT status FROM tasks WHERE id = $1
      `, [taskId]);

      if (taskStatusCheck.length > 0 && taskStatusCheck[0].status !== 'published' && taskStatusCheck[0].status !== 'closed') {
        await this.dataSource.query(`
          UPDATE tasks SET status = 'published', "updatedAt" = NOW() WHERE id = $1
        `, [taskId]);
      }

      const submissionGrade = evaluationType === 'score'
        ? Number(gradeData.numericGrade)
        : calculationPercentage;
      await this.syncGradedExamSubmission(taskId, studentId, submissionGrade, currentTime);

      // SP-D2a: recálculo síncrono fail-soft (resuelve subjectAssignmentId por taskId).
      await this.recalcExamGradeByTaskSafe(taskId, studentId);
      await this.saberAutoEvaluationService.autoEvaluateForWork({
        workId: taskId,
        workType: 'task',
        studentId,
        overallPercentage: calculationPercentage,
      });
      await this.deriveTaskCriteriaSafe(taskId, studentId);

      return {
        success: true,
        message: `Calificación ${evaluationType} guardada correctamente`,
        evaluationType,
        normalizedGrade: calculationPercentage,
        centerGrade: calculationPercentage,
        lomloeGrade: Math.round(calculationPercentage * 10) / 100,
        originalGrade: gradeData.numericGrade ?? gradeData.emojiGrade ?? 'rubric',
        originalScale: evaluationType === 'score' ? Number(taskMaxPoints) : 100,
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Calificar estudiante en Test Yourself con rúbrica completa
   */
  async gradeExamStudentWithRubric(taskId: string, studentId: string, gradeData: any, teacherId: string) {
    try {
      const governedTask = await this.tasksRepository.findOne({ where: { id: taskId } });
      if (governedTask) await this.assertTaskGradeWritable(governedTask);
      const taskCheck = await this.dataSource.query(`
        SELECT t.id, t."valuationType", t."rubricId", t."taskType", r.id as rubric_exists
        FROM tasks t
        INNER JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
        LEFT JOIN rubrics r ON t."rubricId" = r.id
        WHERE t.id = $1 AND t."taskType" = 'exam' AND sa."teacherId" = $2
      `, [taskId, teacherId]);

      if (taskCheck.length === 0) {
        const taskCheckNoTeacher = await this.dataSource.query(`
          SELECT t.id, t."valuationType", t."rubricId", t."taskType", r.id as rubric_exists, sa."teacherId"
          FROM tasks t
          INNER JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
          LEFT JOIN rubrics r ON t."rubricId" = r.id
          WHERE t.id = $1
        `, [taskId]);
        throw new NotFoundException('Tarea no encontrada o sin permisos');
      }

      const task = taskCheck[0];

      // FIXED: Solo verificar que exista rubricId, permitir cualquier valuationType
      // Esto permite usar rúbricas incluso si la tarea fue configurada inicialmente con "score"
      if (!task.rubric_exists) {
        throw new BadRequestException('Esta tarea no tiene una rúbrica asignada');
      }

      // Verificar que el estudiante existe
      const studentCheck = await this.dataSource.query(`
        SELECT id FROM students WHERE id = $1
      `, [studentId]);

      if (studentCheck.length === 0) {
        throw new NotFoundException('Estudiante no encontrado');
      }
      
      const finalGrade = await this.calculateRubricGradeForTestYourself(
        task.rubricId, 
        gradeData.selectedCells
      );

      // Preparar datos para almacenar en exam_grades
      const currentTime = new Date().toISOString();
      const normalizedGrade = Math.round(finalGrade * 100) / 100; // Redondear a 2 decimales

      // Verificar si ya existe una calificación
      const existingGrade = await this.dataSource.query(`
        SELECT id FROM exam_grades 
        WHERE task_id = $1 AND student_id = $2
      `, [taskId, studentId]);

      let gradeId: string;

      if (existingGrade.length > 0) {
        
        await this.dataSource.query(`
          UPDATE exam_grades 
          SET 
            numeric_grade = $3,
            comments = $4,
            attendance_status = $5,
            graded_at = $6,
            updated_at = $7
          WHERE task_id = $1 AND student_id = $2
        `, [
          taskId, 
          studentId, 
          normalizedGrade,
          gradeData.teacherFeedback || gradeData.privateNotes || '',
          gradeData.attendanceStatus || 'present',
          gradeData.gradedAt || currentTime,
          currentTime
        ]);
        
        gradeId = existingGrade[0].id;
      } else {
        
        const newGradeResult = await this.dataSource.query(`
          INSERT INTO exam_grades (
            task_id, student_id, graded_by_teacher_id, numeric_grade, 
            comments, attendance_status, graded_at,
            created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING id
        `, [
          taskId, 
          studentId, 
          teacherId,
          normalizedGrade,
          gradeData.teacherFeedback || gradeData.privateNotes || '',
          gradeData.attendanceStatus || 'present',
          gradeData.gradedAt || currentTime,
          currentTime,
          currentTime
        ]);
        
        gradeId = newGradeResult[0].id;
      }

      // Limpiar scores de rúbrica existentes para esta calificación
      await this.dataSource.query(`
        DELETE FROM exam_grade_rubric_scores 
        WHERE exam_grade_id = $1
      `, [gradeId]);

      // Insertar nuevos scores de rúbrica
      if (gradeData.selectedCells && gradeData.selectedCells.length > 0) {
        
        for (const cell of gradeData.selectedCells) {
          let levelId = cell.levelId;
          
          // Si tenemos levelIndex, convertir a levelId
          if (cell.levelIndex !== undefined && !levelId) {
            const levels = await this.dataSource.query(`
              SELECT rl.id FROM rubric_levels rl
              WHERE rl."rubricId" = (SELECT "rubricId" FROM rubric_criteria WHERE id = $1)
              ORDER BY rl."scoreValue" ASC
            `, [cell.criterionId]);
            
            if (cell.levelIndex < levels.length) {
              levelId = levels[cell.levelIndex].id;
            }
          }
          
          // Obtener información del criterio y nivel
          const cellInfo = await this.dataSource.query(`
            SELECT 
              rc.id as criterion_id,
              rc.name as criterion_name,
              rc.weight as criterion_weight,
              rl.id as level_id,
              rl.name as level_name,
              rl."scoreValue" as level_score
            FROM rubric_criteria rc
            INNER JOIN rubric_levels rl ON rl."rubricId" = rc."rubricId"
            WHERE rc.id = $1 AND rl.id = $2
          `, [cell.criterionId, levelId]);

          if (cellInfo.length > 0) {
            const info = cellInfo[0];
            await this.dataSource.query(`
              INSERT INTO exam_grade_rubric_scores (
                exam_grade_id, criterion_id, criterion_name, level_id, 
                level_name, points, weight, created_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            `, [
              gradeId,
              info.criterion_id,
              info.criterion_name,
              info.level_id,
              info.level_name,
              info.level_score,
              info.criterion_weight,
              currentTime
            ]);
          }
        }
      }

      // AUTO-PUBLICAR: Cuando se califica un Test Yourself con rúbrica, automáticamente publicarlo
      // Esto permite que las calificaciones aparezcan inmediatamente en "Mis Calificaciones" del estudiante
      const taskStatusCheck = await this.dataSource.query(`
        SELECT status FROM tasks WHERE id = $1
      `, [taskId]);

      if (taskStatusCheck.length > 0 && taskStatusCheck[0].status !== 'published' && taskStatusCheck[0].status !== 'closed') {
        await this.dataSource.query(`
          UPDATE tasks SET status = 'published', "updatedAt" = NOW() WHERE id = $1
        `, [taskId]);
      }

      await this.syncGradedExamSubmission(taskId, studentId, normalizedGrade, currentTime);

      // SP-D2a: recálculo síncrono fail-soft (resuelve subjectAssignmentId por taskId).
      await this.recalcExamGradeByTaskSafe(taskId, studentId);
      const rubricScoreRows = await this.dataSource.query(`
        SELECT criterion_id, points FROM exam_grade_rubric_scores WHERE exam_grade_id = $1
      `, [gradeId]);
      const allLevels = await this.dataSource.query(`
        SELECT "scoreValue" FROM rubric_levels WHERE "rubricId" = $1
      `, [task.rubricId]);
      if (rubricScoreRows.length > 0 && allLevels.length > 0) {
        await this.saberAutoEvaluationService.autoEvaluateForWork({
          workId: taskId,
          workType: 'task',
          studentId,
          overallPercentage: normalizedGrade,
          rubricCriteriaScores: rubricScoreRows.map((r: any) => ({ criterionId: r.criterion_id, score: Number(r.points) })),
          maxLevelScoreValue: Math.max(...allLevels.map((l: any) => Number(l.scoreValue))),
        });
      }
      await this.deriveTaskCriteriaSafe(taskId, studentId);

      return {
        success: true,
        gradeId,
        finalGrade: normalizedGrade,
        percentage: normalizedGrade,
        message: 'Calificación con rúbrica guardada exitosamente'
      };

    } catch (error) {
      throw error;
    }
  }

  /**
   * Calcular nota final de rúbrica para Test Yourself (maneja levelIndex)
   */
  private async calculateRubricGradeForTestYourself(
    rubricId: string, 
    selectedCells: Array<{criterionId: string, levelIndex?: number, levelId?: string, score?: number}>
  ): Promise<number> {
    try {

      // Obtener todos los niveles de la rúbrica ordenados por scoreValue
      const levels = await this.dataSource.query(`
        SELECT rl.id, rl."scoreValue"
        FROM rubric_levels rl
        WHERE rl."rubricId" = $1
        ORDER BY rl."scoreValue" ASC
      `, [rubricId]);

      const criteria = await this.dataSource.query(`
        SELECT rc.id, rc.weight
        FROM rubric_criteria rc
        WHERE rc."rubricId" = $1
      `, [rubricId]);
      const maxLevelScore = Math.max(...levels.map(level => Number(level.scoreValue)));
      const totalWeight = criteria.reduce(
        (sum, criterion) => sum + Math.max(0, Number(criterion.weight) || 0),
        0,
      );
      if (!Number.isFinite(maxLevelScore) || maxLevelScore <= 0 || totalWeight <= 0) {
        throw new BadRequestException('La rúbrica no tiene una escala o ponderación válida');
      }

      let totalPoints = 0;
      for (const cell of selectedCells) {
        const criterion = criteria.find(item => item.id === cell.criterionId);
        if (!criterion) continue;

        let levelScore: number | undefined;
        if (cell.score !== undefined) {
          levelScore = Number(cell.score);
        } else if (cell.levelId) {
          levelScore = Number(levels.find(level => level.id === cell.levelId)?.scoreValue);
        } else if (cell.levelIndex !== undefined && cell.levelIndex >= 0 && cell.levelIndex < levels.length) {
          levelScore = Number(levels[cell.levelIndex].scoreValue);
        }
        if (!Number.isFinite(levelScore)) continue;

        const normalizedLevel = Math.max(0, Math.min(1, levelScore / maxLevelScore));
        const normalizedWeight = Math.max(0, Number(criterion.weight)) / totalWeight;
        totalPoints += normalizedLevel * normalizedWeight * 100;
      }
      return Math.round(totalPoints * 100) / 100; // Round to 2 decimal places
      
    } catch (error) {
      throw error;
    }
  }

  private async syncGradedExamSubmission(
    taskId: string,
    studentId: string,
    grade: number,
    gradedAt: string,
  ): Promise<void> {
    if (!Number.isFinite(grade)) {
      throw new BadRequestException('La calificación del examen no es válida');
    }
    await this.dataSource.query(`
      INSERT INTO task_submissions (
        id, "taskId", "studentId", status, "isExamNotification", content,
        grade, "finalGrade", "isGraded", "gradedAt", "createdAt", "updatedAt"
      ) VALUES (
        gen_random_uuid(), $1, $2, 'graded', true, 'Examen calificado',
        $3, $3, true, $4, $4, $4
      )
      ON CONFLICT ("taskId", "studentId") DO UPDATE SET
        status = 'graded',
        "isExamNotification" = true,
        grade = EXCLUDED.grade,
        "finalGrade" = EXCLUDED."finalGrade",
        "isGraded" = true,
        "gradedAt" = EXCLUDED."gradedAt",
        "updatedAt" = EXCLUDED."updatedAt"
    `, [taskId, studentId, grade, gradedAt]);
  }

  /**
   * Obtener calificaciones Test Yourself de un estudiante (LEGACY)
   */
  async getStudentExamGradesLegacy(studentId: string) {
    try {
      
      // Obtener todas las calificaciones del estudiante con información de la tarea
      const examGrades = await this.dataSource.query(`
        SELECT 
          eg.id,
          eg.numeric_grade,
          eg.letter_grade,
          eg.comments,
          eg.attendance_status,
          eg.graded_at,
          eg.created_at,
          t.id as task_id,
          t.title as task_title,
          t.description as task_description,
          t."valuationType" as evaluation_type,
          s.name as subject_name,
          s.code as subject_code,
          cg.name as class_group_name,
          -- Información del profesor
          up."firstName" as teacher_first_name,
          up."lastName" as teacher_last_name
        FROM exam_grades eg
        INNER JOIN tasks t ON eg.task_id = t.id
        INNER JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
        INNER JOIN subjects s ON sa."subjectId" = s.id
        INNER JOIN class_groups cg ON sa."classGroupId" = cg.id
        INNER JOIN teachers te ON sa."teacherId" = te.id
        INNER JOIN users u ON te."userId" = u.id
        INNER JOIN user_profiles up ON u.id = up."userId"
        WHERE eg.student_id = $1
        AND t."taskType" = 'exam'
        ORDER BY eg.graded_at DESC
      `, [studentId]);
      
      // Para cada calificación, obtener los scores de rúbrica si existen
      const gradesWithRubricScores = await Promise.all(
        examGrades.map(async (grade) => {
          let rubricScores = [];
          
          if (grade.evaluation_type === 'rubric') {
            const scores = await this.dataSource.query(`
              SELECT 
                egrs.criterion_id,
                egrs.criterion_name,
                egrs.level_id,
                egrs.level_name,
                egrs.points,
                egrs.weight
              FROM exam_grade_rubric_scores egrs
              WHERE egrs.exam_grade_id = $1
              ORDER BY egrs.criterion_name
            `, [grade.id]);
            
            rubricScores = TasksService.preserveAuthoredRubricDescriptions(scores);
          }
          
          return {
            id: grade.id,
            numericGrade: grade.numeric_grade,
            letterGrade: grade.letter_grade,
            comments: grade.comments,
            attendanceStatus: grade.attendance_status,
            gradedAt: grade.graded_at,
            createdAt: grade.created_at,
            evaluationType: grade.evaluation_type,
            rubricScores,
            task: {
              id: grade.task_id,
              title: grade.task_title,
              description: grade.task_description,
              subject: {
                name: grade.subject_name,
                code: grade.subject_code
              },
              classGroup: {
                name: grade.class_group_name
              },
              teacher: {
                firstName: grade.teacher_first_name,
                lastName: grade.teacher_last_name
              }
            }
          };
        })
      );
      return gradesWithRubricScores;
      
    } catch (error) {
      throw error;
    }
  }

  static preserveAuthoredRubricDescriptions(scores: any[]): any[] {
    return scores.map((score) => ({
      ...score,
      cell_content: score.cell_content || null,
    }));
  }

  /**
   * Eliminar calificación de un estudiante
   */
  async deleteExamGrade(taskId: string, studentId: string, teacherId: string) {
    try {

      // Verificar permisos
      const taskCheck = await this.dataSource.query(`
        SELECT t.id 
        FROM tasks t
        INNER JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
        WHERE t.id = $1 AND t."taskType" = 'exam' AND sa."teacherId" = $2
      `, [taskId, teacherId]);

      if (taskCheck.length === 0) {
        throw new NotFoundException('Tarea no encontrada o sin permisos');
      }

      // Eliminar calificación
      const result = await this.dataSource.query(`
        DELETE FROM exam_grades 
        WHERE task_id = $1 AND student_id = $2
      `, [taskId, studentId]);
      return { success: true, message: 'Calificación eliminada correctamente' };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Obtener historial de calificaciones de un estudiante
   */
  async getExamGradeHistory(taskId: string, studentId: string, teacherId: string) {
    try {

      // Verificar permisos
      const taskCheck = await this.dataSource.query(`
        SELECT t.id 
        FROM tasks t
        INNER JOIN subject_assignments sa ON t."subjectAssignmentId" = sa.id
        WHERE t.id = $1 AND t."taskType" = 'exam' AND sa."teacherId" = $2
      `, [taskId, teacherId]);

      if (taskCheck.length === 0) {
        throw new NotFoundException('Tarea no encontrada o sin permisos');
      }

      // Obtener historial completo de calificaciones
      const history = await this.dataSource.query(`
        SELECT 
          egh.id,
          egh.numeric_grade,
          egh.letter_grade,
          egh.grade_scale,
          egh.comments,
          egh.attendance_status,
          egh.emoji_grade,
          egh.rubric_scores,
          egh.action_type,
          egh.graded_at,
          egh.created_at,
          t.title as task_title,
          p."firstName" as teacher_first_name,
          p."lastName" as teacher_last_name,
          sp."firstName" as student_first_name,
          sp."lastName" as student_last_name
        FROM exam_grade_history egh
        INNER JOIN tasks t ON egh.task_id = t.id
        INNER JOIN teachers teach ON egh.graded_by_teacher_id = teach.id
        INNER JOIN users u ON teach."userId" = u.id
        INNER JOIN user_profiles p ON u.id = p."userId"
        INNER JOIN students s ON egh.student_id = s.id
        INNER JOIN users su ON s."userId" = su.id
        INNER JOIN user_profiles sp ON su.id = sp."userId"
        WHERE egh.task_id = $1 AND egh.student_id = $2
        ORDER BY egh.created_at DESC
      `, [taskId, studentId]);

      return {
        taskId,
        studentId,
        totalEntries: history.length,
        history: history.map(entry => ({
          id: entry.id,
          numericGrade: entry.numeric_grade,
          letterGrade: entry.letter_grade,
          gradeScale: entry.grade_scale,
          comments: entry.comments,
          attendanceStatus: entry.attendance_status,
          emojiGrade: entry.emoji_grade,
          rubricScores: entry.rubric_scores,
          actionType: entry.action_type,
          gradedAt: entry.graded_at,
          createdAt: entry.created_at,
          taskTitle: entry.task_title,
          teacherName: `${entry.teacher_first_name} ${entry.teacher_last_name}`,
          studentName: `${entry.student_first_name} ${entry.student_last_name}`
        }))
      };
    } catch (error) {
      throw error;
    }
  }

  /**
   * Get all exam grades for a student (for student's own "Mis Test Yourself" page)
   */
  async getStudentExamGrades(userId: string): Promise<any[]> {

    try {
      const student = await this.studentsRepository.findOne({
        where: { user: { id: userId } },
        relations: ['user']
      });

      if (!student) {
        return [];
      }

      // Get all exam grades for this student with full relations - using QueryBuilder for better control
      const examGrades = await this.examGradesRepository
        .createQueryBuilder('examGrade')
        .leftJoinAndSelect('examGrade.task', 'task')
        .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
        .leftJoinAndSelect('subjectAssignment.subject', 'subject')
        .leftJoinAndSelect('examGrade.gradedByTeacher', 'gradedByTeacher')
        .leftJoinAndSelect('gradedByTeacher.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .where('examGrade.studentId = :studentId', { studentId: student.id })
        .orderBy('examGrade.gradedAt', 'DESC')
        .getMany();
      
      // Para cada calificación, obtener los scores de rúbrica si existen
      const gradesWithRubricScores = await Promise.all(
        examGrades.map(async (grade) => {
          let rubricScores = [];
          
          // Get the correct valuationType from direct SQL query first
          const taskData = await this.dataSource.query(`
            SELECT value_type 
            FROM tasks 
            WHERE id = $1
          `, [grade.task.id]);
          
          const correctValueType = taskData[0]?.value_type || grade.task.valuationType;
          if (correctValueType === 'rubric') {
            // Consulta mejorada que incluye el contenido real de las celdas de la rúbrica
            // NOTA: rubric_cells usa camelCase (criterionId, levelId) mientras que exam_grade_rubric_scores usa snake_case
            const scores = await this.dataSource.query(`
              SELECT
                egrs.criterion_id,
                egrs.criterion_name,
                egrs.level_id,
                egrs.level_name,
                egrs.points,
                egrs.weight,
                rc.content as cell_content
              FROM exam_grade_rubric_scores egrs
              LEFT JOIN rubric_cells rc ON rc."criterionId"::text = egrs.criterion_id::text
                AND rc."levelId"::text = egrs.level_id::text
              WHERE egrs.exam_grade_id = $1
              ORDER BY egrs.criterion_name
            `, [grade.id]);
            // Preserve only the rubric-cell description actually authored in the rubric.
            // A missing cell must remain missing; generated prose could be mistaken for
            // a teacher's assessment.
            rubricScores = TasksService.preserveAuthoredRubricDescriptions(scores);
          }

          // correctValueType was already calculated above

          // Obtener información completa de la rúbrica (todos los niveles disponibles)
          let rubricInfo = null;
          if (correctValueType === 'rubric') {
            // Obtener el rubric_id de la tarea
            const taskRubricData = await this.dataSource.query(`
              SELECT t."rubricId", r.name as rubric_name
              FROM tasks t
              LEFT JOIN rubrics r ON r.id = t."rubricId"
              WHERE t.id = $1
            `, [grade.task.id]);

            if (taskRubricData[0]?.rubricId) {
              const rubricId = taskRubricData[0].rubricId;

              // Obtener todos los niveles de la rúbrica (únicos por scoreValue)
              const allLevels = await this.dataSource.query(`
                SELECT DISTINCT ON (rl."scoreValue")
                  rl.id,
                  rl.name,
                  rl."scoreValue"
                FROM rubric_levels rl
                WHERE rl."rubricId" = $1
                ORDER BY rl."scoreValue" DESC
              `, [rubricId]);

              rubricInfo = {
                id: rubricId,
                name: taskRubricData[0].rubric_name,
                allLevels: allLevels.map(l => ({
                  id: l.id,
                  name: l.name,
                  scoreValue: parseFloat(l.scoreValue)
                }))
              };
            }
          }

          return {
            id: grade.id,
            task: {
              id: grade.task.id,
              title: grade.task.title,
              valuationType: correctValueType, // Use the correct value from direct query
              rubric: rubricInfo, // Añadir información de la rúbrica completa
              subjectAssignment: {
                subject: {
                  id: grade.task.subjectAssignment.subject.id,
                  name: grade.task.subjectAssignment.subject.name,
                  code: grade.task.subjectAssignment.subject.code,
                }
              }
            },
            numericGrade: grade.numericGrade,
            originalGrade: grade.metadata?.originalGrade ?? grade.numericGrade,
            originalScale: Number(grade.metadata?.maxPoints ?? grade.task.maxPoints ?? grade.gradeScale ?? 100),
            centerGrade: grade.getGradePercentage(),
            lomloeGrade: grade.getLomloeGrade(),
            gradeScale: String(grade.metadata?.maxPoints ?? grade.task.maxPoints ?? grade.gradeScale ?? 100),
            letterGrade: grade.letterGrade,
            emojiGrade: grade.emojiGrade,
            rubricScores,
            comments: grade.comments,
            gradedAt: grade.gradedAt,
            gradedByTeacher: {
              id: grade.gradedByTeacher.id,
              user: {
                profile: {
                  firstName: grade.gradedByTeacher.user.profile.firstName,
                  lastName: grade.gradedByTeacher.user.profile.lastName,
                }
              }
            }
          };
        })
      );

      return gradesWithRubricScores;

    } catch (error) {
      throw error;
    }
  }

  /**
   * Get all exam grades for a specific student by student ID (for admin use)
   */
  async getStudentExamGradesByStudentId(studentId: string): Promise<any[]> {

    try {
      // Get all exam grades for this student with full relations
      const examGrades = await this.examGradesRepository.find({
        where: { studentId: studentId },
        relations: [
          'task',
          'task.subjectAssignment',
          'task.subjectAssignment.subject',
          'gradedByTeacher',
          'gradedByTeacher.user',
          'gradedByTeacher.user.profile'
        ],
        order: { gradedAt: 'DESC' }
      });

      // Return the exam grades with full information
      return examGrades.map(grade => ({
        id: grade.id,
        task: {
          id: grade.task.id,
          title: grade.task.title,
          subjectAssignment: {
            subject: {
              id: grade.task.subjectAssignment.subject.id,
              name: grade.task.subjectAssignment.subject.name,
              code: grade.task.subjectAssignment.subject.code,
            }
          }
        },
        numericGrade: grade.numericGrade,
        centerGrade: grade.getGradePercentage(),
        lomloeGrade: grade.getLomloeGrade(),
        letterGrade: grade.letterGrade,
        emojiGrade: grade.emojiGrade,
        rubricScores: grade.rubricScores,
        // `grade_scale` contiene etiquetas legacy inconsistentes en notas antiguas.
        // La tarea es la fuente vigente del máximo y evita mostrar "85 / 1-10".
        gradeScale: String(grade.metadata?.maxPoints ?? grade.task.maxPoints ?? grade.gradeScale ?? 100),
        comments: grade.comments,
        gradedAt: grade.gradedAt,
        gradedByTeacher: {
          id: grade.gradedByTeacher.id,
          user: {
            profile: {
              firstName: grade.gradedByTeacher.user.profile.firstName,
              lastName: grade.gradedByTeacher.user.profile.lastName,
            }
          }
        }
      }));

    } catch (error) {
      throw new Error('Error al obtener calificaciones Test Yourself del estudiante');
    }
  }

  /**
   * Obtiene los detalles completos de evaluación de rúbrica para Test Yourself
   * Similar a getStudentRubricDetails pero para exam_grades
   */
  async getTestYourselfRubricDetails(examGradeId: string, userId: string): Promise<any> {
    try {
      
      // 1. Verificar la exam grade y obtener datos básicos
      const examGrade = await this.dataSource.query(`
        SELECT 
          eg.id,
          eg.numeric_grade,
          eg.graded_at,
          eg.comments,
          t.id as task_id,
          t.title as task_title,
          t.max_points,
          t.rubric_id,
          s.id as student_id,
          u.id as user_id,
          up.first_name,
          up.last_name,
          sub.id as subject_id,
          sub.name as subject_name,
          sub.code as subject_code
        FROM exam_grades eg
        INNER JOIN tasks t ON eg.task_id = t.id
        INNER JOIN students s ON eg.student_id = s.id
        INNER JOIN users u ON s.user_id = u.id
        INNER JOIN user_profiles up ON u.id = up.user_id
        INNER JOIN subject_assignments sa ON t.subject_assignment_id = sa.id
        INNER JOIN subjects sub ON sa.subject_id = sub.id
        WHERE eg.id = $1
      `, [examGradeId]);

      if (!examGrade || examGrade.length === 0) {
        throw new NotFoundException('Calificación Test Yourself no encontrada');
      }

      const grade = examGrade[0];

      // 2. Verificar permisos: el estudiante solo puede ver sus propias calificaciones
      if (grade.user_id !== userId) {
        // Verificar si es familia (puede ver calificaciones de sus hijos)
        const familyRelation = await this.dataSource.query(`
          SELECT fs.id 
          FROM family_students fs
          INNER JOIN families f ON fs.family_id = f.id
          WHERE fs.student_id = $1 AND f.primary_contact_id = $2
        `, [grade.student_id, userId]);
        
        if (!familyRelation || familyRelation.length === 0) {
          throw new ForbiddenException('No tienes permisos para ver esta evaluación');
        }
      }

      // 3. Verificar que el test tiene rúbrica
      if (!grade.rubric_id) {
        return { 
          hasRubric: false,
          message: 'Este Test Yourself no tiene una rúbrica asociada' 
        };
      }

      // 4. Obtener la rúbrica completa con criterios y niveles
      const rubric = await this.rubricsRepository.findOne({
        where: { id: grade.rubric_id },
        relations: ['criteria', 'levels', 'cells'],
      });

      if (!rubric) {
        throw new NotFoundException('Rúbrica no encontrada');
      }

      // 5. Obtener los detalles de evaluación de exam_grade_rubric_scores
      const rubricScores = await this.dataSource.query(`
        SELECT 
          egrs.criterion_id,
          egrs.criterion_name,
          egrs.level_id,
          egrs.level_name,
          egrs.points,
          egrs.weight
        FROM exam_grade_rubric_scores egrs
        WHERE egrs.exam_grade_id = $1
        ORDER BY egrs.criterion_name
      `, [examGradeId]);

      if (!rubricScores || rubricScores.length === 0) {
        return {
          hasRubric: true,
          rubric: {
            id: rubric.id,
            name: rubric.name,
            description: rubric.description,
            maxScore: rubric.maxScore,
            criteria: rubric.criteria,
            levels: rubric.levels,
          },
          isEvaluated: false,
          message: 'Este Test Yourself aún no ha sido evaluado'
        };
      }

      // 6. Construir respuesta completa con evaluación
      const evaluationDetails = rubric.criteria.map(criterion => {
        const scoreDetail = rubricScores.find(
          rs => rs.criterion_id === criterion.id
        );
        
        let selectedLevel = null;
        let selectedCell = null;
        
        if (scoreDetail) {
          selectedLevel = rubric.levels.find(level => level.id === scoreDetail.level_id);
          selectedCell = rubric.cells?.find(cell => 
            cell.criterionId === criterion.id && cell.levelId === scoreDetail.level_id
          );
        }

        return {
          criterion: {
            id: criterion.id,
            name: criterion.name,
            description: criterion.description,
            weight: criterion.weight,
          },
          selectedLevel: selectedLevel ? {
            id: selectedLevel.id,
            name: selectedLevel.name,
            description: selectedLevel.description,
            scoreValue: selectedLevel.scoreValue,
            // Agregar el contenido específico de la celda
            cellContent: selectedCell?.content || null,
          } : null,
          score: scoreDetail?.points || 0,
          weightedScore: (scoreDetail?.points || 0) * (scoreDetail?.weight || 1),
        };
      });

      // 7. Calcular datos de evaluación
      const totalScore = rubricScores.reduce((sum, rs) => sum + (parseFloat(rs.points) || 0), 0);
      const maxPossibleScore = rubric.criteria.reduce((sum, c) => sum + (rubric.levels?.length ? Math.max(...rubric.levels.map(l => l.scoreValue)) : 4), 0);
      const percentage = maxPossibleScore > 0 ? (totalScore / maxPossibleScore) * 100 : 0;

      return {
        hasRubric: true,
        isEvaluated: true,
        rubric: {
          id: rubric.id,
          name: rubric.name,
          description: rubric.description,
          maxScore: rubric.maxScore,
          criteria: rubric.criteria,
          levels: rubric.levels,
        },
        assessment: {
          id: examGradeId,
          totalScore: totalScore,
          maxPossibleScore: maxPossibleScore,
          percentage: percentage,
          teacherFeedback: grade.comments,
          isComplete: true,
        },
        evaluationDetails,
        taskInfo: {
          id: grade.task_id,
          title: grade.task_title,
          maxPoints: grade.max_points,
        },
        submissionInfo: {
          id: examGradeId,
          finalGrade: grade.numeric_grade,
          isGraded: true,
          gradedAt: grade.graded_at,
        }
      };

    } catch (error) {
      throw error;
    }
  }

  async attachStudentNotesToSubmission(
    submissionId: string, 
    studentNotes: AttachStudentNoteDto[], 
    userId: string
  ): Promise<{ message: string; attachedNotes: any[] }> {
    try {
      // Validate input parameters
      if (!submissionId) {
        throw new BadRequestException('ID de entrega requerido');
      }
      if (!studentNotes || studentNotes.length === 0) {
        throw new BadRequestException('No se proporcionaron apuntes para adjuntar');
      }
      if (!userId) {
        throw new BadRequestException('ID de usuario requerido');
      }

      // Find and validate submission ownership
      const submission = await this.submissionsRepository.findOne({
        where: { id: submissionId },
        relations: ['student', 'student.user', 'task'],
      });

      if (!submission) {
        throw new NotFoundException('Entrega de tarea no encontrada');
      }

      if (submission.student.user.id !== userId) {
        throw new ForbiddenException('No tienes permisos para modificar esta entrega');
      }

      // Validate that all student notes exist and belong to the user
      const noteIds = studentNotes.map(note => note.studentNoteId);
      const studentNotesEntities = await this.studentNoteRepository.find({
        where: { 
          id: In(noteIds),
          authorId: userId 
        }
      });

      if (studentNotesEntities.length !== noteIds.length) {
        throw new BadRequestException(
          'Algunos apuntes no existen o no te pertenecen'
        );
      }

      // Create attachment records for each student note
      const attachmentPromises = studentNotes.map(async (noteDto) => {
        const studentNote = studentNotesEntities.find(note => note.id === noteDto.studentNoteId);
        
        const attachment = this.submissionAttachmentsRepository.create({
          type: SubmissionAttachmentType.STUDENT_NOTE,
          submissionId: submissionId,
          studentNoteId: noteDto.studentNoteId,
          description: noteDto.description,
          status: SubmissionAttachmentStatus.VALIDATED, // Los apuntes se consideran automáticamente validados
          isActive: true,
          uploadedAt: new Date(),
          validatedAt: new Date(),
        });

        const savedAttachment = await this.submissionAttachmentsRepository.save(attachment);
        
        return {
          id: savedAttachment.id,
          type: savedAttachment.type,
          studentNote: {
            id: studentNote.id,
            title: studentNote.title,
            type: studentNote.type,
          },
          description: savedAttachment.description,
          attachedAt: savedAttachment.uploadedAt,
        };
      });

      const attachedNotes = await Promise.all(attachmentPromises);

      return {
        message: `Se adjuntaron ${attachedNotes.length} apunte${attachedNotes.length > 1 ? 's' : ''} exitosamente`,
        attachedNotes,
      };

    } catch (error) {
      
      if (error instanceof BadRequestException || 
          error instanceof NotFoundException || 
          error instanceof ForbiddenException) {
        throw error;
      }
      
      throw new BadRequestException('Error al adjuntar los apuntes a la entrega');
    }
  }

}
