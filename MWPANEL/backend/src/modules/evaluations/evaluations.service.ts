import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as ExcelJS from 'exceljs';
import { Evaluation, EvaluationStatus } from './entities/evaluation.entity';
import { CompetencyEvaluation } from './entities/competency-evaluation.entity';
import { EvaluationPeriod, PeriodType } from './entities/evaluation-period.entity';
import { RadarEvaluation } from './entities/radar-evaluation.entity';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { Subject } from '../students/entities/subject.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { Competency } from '../competencies/entities/competency.entity';
import { CreateEvaluationDto, CompetencyEvaluationDto } from './dto/create-evaluation.dto';
import { UpdateEvaluationDto } from './dto/update-evaluation.dto';
import { AcademicRecordsSyncService } from '../academic-records/services/academic-records-sync.service';
import { EvaluationGovernanceService } from './services/evaluation-governance.service';

@Injectable()
export class EvaluationsService {
  private readonly logger = new Logger(EvaluationsService.name);

  constructor(
    @InjectRepository(Evaluation)
    private evaluationsRepository: Repository<Evaluation>,
    @InjectRepository(CompetencyEvaluation)
    private competencyEvaluationsRepository: Repository<CompetencyEvaluation>,
    @InjectRepository(EvaluationPeriod)
    private evaluationPeriodsRepository: Repository<EvaluationPeriod>,
    @InjectRepository(RadarEvaluation)
    private radarEvaluationsRepository: Repository<RadarEvaluation>,
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(Subject)
    private subjectsRepository: Repository<Subject>,
    @InjectRepository(AcademicYear)
    private academicYearsRepository: Repository<AcademicYear>,
    @InjectRepository(Competency)
    private competenciesRepository: Repository<Competency>,
    private readonly academicRecordsSyncService: AcademicRecordsSyncService,
    private readonly governance: EvaluationGovernanceService,
  ) {}

  async findAll(): Promise<Evaluation[]> {
    return this.evaluationsRepository.find({
      relations: [
        'student', 
        'student.user', 
        'student.user.profile',
        'teacher', 
        'teacher.user', 
        'teacher.user.profile',
        'subject', 
        'period',
        'competencyEvaluations',
        'competencyEvaluations.competency'
      ],
      order: { createdAt: 'DESC' }
    });
  }

  async findOne(id: string): Promise<Evaluation> {
    const evaluation = await this.evaluationsRepository.findOne({
      where: { id },
      relations: [
        'student', 
        'student.user', 
        'student.user.profile',
        'teacher', 
        'teacher.user', 
        'teacher.user.profile',
        'subject', 
        'period',
        'competencyEvaluations',
        'competencyEvaluations.competency'
      ],
    });

    if (!evaluation) {
      throw new NotFoundException(`Evaluación con ID ${id} no encontrada`);
    }

    return evaluation;
  }

  async findByStudent(studentId: string): Promise<Evaluation[]> {
    return this.evaluationsRepository.find({
      where: { student: { id: studentId } },
      relations: [
        'student', 
        'student.user', 
        'student.user.profile',
        'teacher', 
        'teacher.user', 
        'teacher.user.profile',
        'subject', 
        'period',
        'competencyEvaluations',
        'competencyEvaluations.competency'
      ],
      order: { createdAt: 'DESC' }
    });
  }

  async findByTeacher(teacherId: string): Promise<Evaluation[]> {
    return this.evaluationsRepository.find({
      where: { teacher: { id: teacherId } },
      relations: [
        'student', 
        'student.user', 
        'student.user.profile',
        'teacher', 
        'teacher.user', 
        'teacher.user.profile',
        'subject', 
        'period',
        'competencyEvaluations',
        'competencyEvaluations.competency'
      ],
      order: { createdAt: 'DESC' }
    });
  }

  async create(createEvaluationDto: CreateEvaluationDto, actor?: any): Promise<Evaluation> {
    // Verificar que todas las entidades existen
    const student = await this.studentsRepository.findOne({
      where: { id: createEvaluationDto.studentId }
    });
    if (!student) {
      throw new NotFoundException(`Estudiante con ID ${createEvaluationDto.studentId} no encontrado`);
    }

    const teacher = await this.teachersRepository.findOne({
      where: { id: createEvaluationDto.teacherId }
    });
    if (!teacher) {
      throw new NotFoundException(`Profesor con ID ${createEvaluationDto.teacherId} no encontrado`);
    }

    const subject = await this.subjectsRepository.findOne({
      where: { id: createEvaluationDto.subjectId }
    });
    if (!subject) {
      throw new NotFoundException(`Asignatura con ID ${createEvaluationDto.subjectId} no encontrada`);
    }

    const period = await this.evaluationPeriodsRepository.findOne({
      where: { id: createEvaluationDto.periodId },
      relations: ['academicYear'],
    });
    if (!period) {
      throw new NotFoundException(`Período con ID ${createEvaluationDto.periodId} no encontrado`);
    }
    await this.governance.assertPeriodWritable(period.id);

    // Resolver todas las competencias antes de persistir nada. Así un ID inválido
    // no deja una evaluación borrador huérfana o evaluaciones parciales.
    const competencies = await Promise.all(
      createEvaluationDto.competencyEvaluations.map(async (compEval) => {
        const competency = await this.competenciesRepository.findOne({
          where: { id: compEval.competencyId },
        });
        if (!competency) {
          throw new NotFoundException(`Competencia con ID ${compEval.competencyId} no encontrada`);
        }
        return competency;
      }),
    );

    // Crear la evaluación vinculada también directamente al curso. Las vistas de
    // calificaciones filtran por este campo y no deben depender de joins implícitos.
    const evaluation = this.evaluationsRepository.create({
      student,
      teacher,
      subject,
      period,
      academicYearId: period.academicYear?.id ?? null,
      generalObservations: createEvaluationDto.generalObservations,
      status: EvaluationStatus.DRAFT
    });

    const savedEvaluation = await this.evaluationsRepository.save(evaluation);

    // Crear evaluaciones por competencia
    for (const [index, compEval] of createEvaluationDto.competencyEvaluations.entries()) {
      const competencyEvaluation = this.competencyEvaluationsRepository.create({
        evaluation: savedEvaluation,
        competency: competencies[index],
        score: compEval.score,
        observations: compEval.observations,
        isActive: compEval.isActive ?? true,
      });

      await this.competencyEvaluationsRepository.save(competencyEvaluation);
    }

    // Calcular puntuación general (solo competencias activas)
    const activeCompetencies = createEvaluationDto.competencyEvaluations.filter(comp => comp.isActive !== false);
    const avgScore = activeCompetencies.length > 0 
      ? activeCompetencies.reduce((sum, comp) => sum + comp.score, 0) / activeCompetencies.length
      : 0;
    savedEvaluation.overallScore = Math.round(avgScore * 100) / 100;
    await this.evaluationsRepository.save(savedEvaluation);

    await this.governance.appendAudit({
      entityType: 'evaluation', entityId: savedEvaluation.id, action: 'created',
      actorUserId: actor?.id || null, academicYearId: period.academicYear?.id || null,
      evaluationPeriodId: period.id, reason: actor?.changeReason || 'Creación de evaluación',
      newValue: { studentId: createEvaluationDto.studentId, subjectId: createEvaluationDto.subjectId, overallScore: savedEvaluation.overallScore },
    });
    return this.findOne(savedEvaluation.id);
  }

  async update(id: string, updateEvaluationDto: UpdateEvaluationDto, actor?: any): Promise<Evaluation> {
    const evaluation = await this.findOne(id);
    await this.governance.assertPeriodWritable(evaluation.period.id);
    if (!actor?.changeReason?.trim()) throw new BadRequestException('Debe indicar el motivo del cambio en X-Change-Reason');
    const before = { status: evaluation.status, overallScore: evaluation.overallScore, generalObservations: evaluation.generalObservations };

    // Actualizar campos básicos
    if (updateEvaluationDto.generalObservations !== undefined) {
      evaluation.generalObservations = updateEvaluationDto.generalObservations;
    }
    if (updateEvaluationDto.status !== undefined) {
      evaluation.status = updateEvaluationDto.status;
    }

    // Si hay nuevas evaluaciones por competencia, eliminar las existentes y crear nuevas
    if (updateEvaluationDto.competencyEvaluations) {
      // Eliminar evaluaciones existentes
      await this.competencyEvaluationsRepository.delete({ evaluation: { id } });

      // Crear nuevas evaluaciones
      for (const compEval of updateEvaluationDto.competencyEvaluations) {
        const competency = await this.competenciesRepository.findOne({
          where: { id: compEval.competencyId }
        });
        if (!competency) {
          throw new NotFoundException(`Competencia con ID ${compEval.competencyId} no encontrada`);
        }

        const competencyEvaluation = this.competencyEvaluationsRepository.create({
          evaluation,
          competency,
          score: compEval.score,
          observations: compEval.observations,
          isActive: compEval.isActive ?? true // Por defecto activa si no se especifica
        });

        await this.competencyEvaluationsRepository.save(competencyEvaluation);
      }

      // Recalcular puntuación general (solo competencias activas)
      const activeCompetencies = updateEvaluationDto.competencyEvaluations.filter(comp => comp.isActive !== false);
      const avgScore = activeCompetencies.length > 0 
        ? activeCompetencies.reduce((sum, comp) => sum + comp.score, 0) / activeCompetencies.length
        : 0;
      evaluation.overallScore = Math.round(avgScore * 100) / 100;
    }

    await this.evaluationsRepository.save(evaluation);
    await this.governance.appendAudit({
      entityType: 'evaluation', entityId: evaluation.id, action: 'updated', actorUserId: actor?.id || null,
      academicYearId: evaluation.academicYearId, evaluationPeriodId: evaluation.period.id,
      reason: actor?.changeReason || '', previousValue: before,
      newValue: { status: evaluation.status, overallScore: evaluation.overallScore, generalObservations: evaluation.generalObservations },
    });
    return this.findOne(id);
  }

  async remove(id: string, user?: any): Promise<void> {
    const evaluation = await this.findOne(id);
    await this.governance.assertPeriodWritable(evaluation.period.id);
    if (!user?.changeReason?.trim()) throw new BadRequestException('Debe indicar el motivo del cambio en X-Change-Reason');

    // Si es un profesor, verificar que solo puede borrar sus propias evaluaciones
    if (user && user.role === 'teacher' && user.teacherId !== evaluation.teacher.id) {
      throw new BadRequestException('No tienes permisos para eliminar esta evaluación');
    }

    // Usar transacción para eliminar en orden correcto
    await this.evaluationsRepository.manager.transaction(async manager => {
      await manager.query('DELETE FROM competency_evaluations WHERE "evaluationId" = $1', [id]);
      await manager.query('DELETE FROM evaluations WHERE id = $1', [id]);
    });
    await this.governance.appendAudit({
      entityType: 'evaluation', entityId: id, action: 'deleted', actorUserId: user?.id || null,
      academicYearId: evaluation.academicYearId, evaluationPeriodId: evaluation.period.id,
      reason: user?.changeReason || '',
      previousValue: { status: evaluation.status, overallScore: evaluation.overallScore },
    });
  }

  async generateRadarChart(studentId: string, periodId: string): Promise<RadarEvaluation> {
    // Obtener evaluaciones del estudiante en el período
    const evaluations = await this.evaluationsRepository.find({
      where: { 
        student: { id: studentId },
        period: { id: periodId }
      },
      relations: ['competencyEvaluations', 'competencyEvaluations.competency', 'period']
    });

    if (evaluations.length === 0) {
      throw new NotFoundException(`No se encontraron evaluaciones para el estudiante en el período especificado`);
    }

    const student = await this.studentsRepository.findOne({
      where: { id: studentId }
    });
    const period = await this.evaluationPeriodsRepository.findOne({
      where: { id: periodId }
    });

    // Calcular promedios por competencia
    const competencyScores = new Map<string, { scores: number[], competency: Competency }>();

    evaluations.forEach(evaluation => {
      evaluation.competencyEvaluations.forEach(compEval => {
        // Solo incluir competencias activas en el radar
        if (compEval.isActive !== false) {
          const compId = compEval.competency.id;
          if (!competencyScores.has(compId)) {
            competencyScores.set(compId, { scores: [], competency: compEval.competency });
          }
          competencyScores.get(compId)!.scores.push(compEval.score);
        }
      });
    });

    const radarData = Array.from(competencyScores.entries()).map(([compId, data]) => {
      const avgScore = data.scores.reduce((sum, score) => sum + score, 0) / data.scores.length;
      return {
        code: data.competency.code,
        name: data.competency.name,
        score: Math.round(avgScore * 100) / 100,
        maxScore: 5,
      };
    });

    const overallScore = radarData.length > 0
      ? radarData.reduce((sum, comp) => sum + comp.score, 0) / radarData.length
      : 0;

    // Eliminar radar existente si existe
    await this.radarEvaluationsRepository.delete({
      student: { id: studentId },
      period: { id: periodId }
    });

    // Crear nuevo radar
    const radarEvaluation = this.radarEvaluationsRepository.create({
      student,
      period,
      data: {
        competencies: radarData,
        overallScore: Math.round(overallScore * 100) / 100,
        date: new Date()
      }
    });

    return this.radarEvaluationsRepository.save(radarEvaluation);
  }

  async getRadarChart(studentId: string, periodId: string): Promise<RadarEvaluation> {
    const radar = await this.radarEvaluationsRepository.findOne({
      where: {
        student: { id: studentId },
        period: { id: periodId }
      },
      relations: ['student', 'student.user', 'student.user.profile', 'period']
    });

    if (!radar) {
      // Generar si no existe
      return this.generateRadarChart(studentId, periodId);
    }

    return radar;
  }

  async getAllPeriods(academicYearId?: string): Promise<EvaluationPeriod[]> {
    return this.evaluationPeriodsRepository.find({
      where: {
        academicYear: academicYearId
          ? { id: academicYearId }
          : { isCurrent: true, isArchived: false },
      },
      relations: ['academicYear'],
      order: { startDate: 'ASC' }
    });
  }

  async getActivePeriod(): Promise<EvaluationPeriod> {
    const period = await this.evaluationPeriodsRepository.findOne({
      where: {
        isActive: true,
        academicYear: { isCurrent: true, isArchived: false },
      },
      relations: ['academicYear']
    });

    if (!period) {
      throw new NotFoundException('No hay período de evaluación activo');
    }

    return period;
  }

  async createEvaluationPeriods(): Promise<EvaluationPeriod[]> {
    // Obtener año académico actual
    const academicYear = await this.academicYearsRepository.findOne({
      where: { isCurrent: true, isArchived: false }
    });

    if (!academicYear) {
      throw new NotFoundException('No hay año académico activo');
    }

    // Verificar si ya existen períodos para este año
    const existingPeriods = await this.evaluationPeriodsRepository.find({
      where: { academicYear: { id: academicYear.id } }
    });

    if (existingPeriods.length > 0) {
      return existingPeriods;
    }

    // Crear períodos para el año académico derivando fechas del año académico activo
    const startYear = new Date(academicYear.startDate).getFullYear(); // ej. 2025 para curso 2025-2026
    const endYear = new Date(academicYear.endDate).getFullYear();     // ej. 2026 para curso 2025-2026

    const periods = [
      {
        name: '1º Trimestre',
        type: PeriodType.TRIMESTER_1,
        startDate: new Date(academicYear.startDate),
        endDate: new Date(`${startYear}-12-20`),
        isActive: true
      },
      {
        name: '2º Trimestre',
        type: PeriodType.TRIMESTER_2,
        startDate: new Date(`${endYear}-01-08`),
        endDate: new Date(`${endYear}-03-28`),
        isActive: false
      },
      {
        name: '3º Trimestre',
        type: PeriodType.TRIMESTER_3,
        startDate: new Date(`${endYear}-04-07`),
        endDate: new Date(`${endYear}-06-20`),
        isActive: false
      },
      {
        name: 'Evaluación Final',
        type: PeriodType.FINAL,
        startDate: new Date(academicYear.startDate),
        endDate: new Date(academicYear.endDate),
        isActive: false
      }
    ];

    const createdPeriods = [];
    for (const periodData of periods) {
      const period = this.evaluationPeriodsRepository.create({
        ...periodData,
        academicYear
      });
      const savedPeriod = await this.evaluationPeriodsRepository.save(period);
      createdPeriods.push(savedPeriod);
    }

    return createdPeriods;
  }

  async getEvaluationStats() {
    try {
      const [
        totalEvaluations,
        draftEvaluations,
        submittedEvaluations,
        reviewedEvaluations,
        finalizedEvaluations
      ] = await Promise.all([
        this.evaluationsRepository.count(),
        this.evaluationsRepository.count({ where: { status: EvaluationStatus.DRAFT } }),
        this.evaluationsRepository.count({ where: { status: EvaluationStatus.SUBMITTED } }),
        this.evaluationsRepository.count({ where: { status: EvaluationStatus.REVIEWED } }),
        this.evaluationsRepository.count({ where: { status: EvaluationStatus.FINALIZED } })
      ]);

      // Calcular promedio de puntuaciones (de evaluaciones finalizadas)
      const evaluationsWithScores = await this.evaluationsRepository.find({
        where: { status: EvaluationStatus.FINALIZED },
        select: ['overallScore']
      });

      const averageScore = evaluationsWithScores.length > 0
        ? evaluationsWithScores.reduce((sum, evaluation) => sum + (evaluation.overallScore || 0), 0) / evaluationsWithScores.length
        : 0;

      const completionRate = totalEvaluations > 0 
        ? (finalizedEvaluations / totalEvaluations) * 100 
        : 0;

      // Mapear a formato esperado por el frontend
      return {
        total: totalEvaluations,
        completed: finalizedEvaluations,
        pending: submittedEvaluations + reviewedEvaluations,
        overdue: draftEvaluations, // Las evaluaciones en borrador se consideran pendientes/atrasadas
        averageScore: Math.round(averageScore * 10) / 10,
        completionRate: Math.round(completionRate * 10) / 10
      };
    } catch (error) {
      throw new BadRequestException(`Error obteniendo estadísticas: ${error.message}`);
    }
  }

  // ==================== CRUD PERÍODOS DE EVALUACIÓN ====================

  async createPeriod(createPeriodDto: any): Promise<EvaluationPeriod> {
    try {
      // Obtener año académico
      const academicYear = await this.academicYearsRepository.findOne({
        where: { id: createPeriodDto.academicYearId }
      });

      if (!academicYear) {
        throw new NotFoundException('Año académico no encontrado');
      }

      const period = this.evaluationPeriodsRepository.create({
        name: createPeriodDto.name,
        type: createPeriodDto.type,
        startDate: new Date(createPeriodDto.startDate),
        endDate: new Date(createPeriodDto.endDate),
        isActive: createPeriodDto.isActive || false,
        academicYear
      });

      return await this.evaluationPeriodsRepository.save(period);
    } catch (error) {
      throw new BadRequestException(`Error creando período: ${error.message}`);
    }
  }

  async getPeriod(id: string): Promise<EvaluationPeriod> {
    const period = await this.evaluationPeriodsRepository.findOne({
      where: { id },
      relations: ['academicYear']
    });

    if (!period) {
      throw new NotFoundException('Período no encontrado');
    }

    return period;
  }

  async updatePeriod(id: string, updatePeriodDto: any, actor?: any): Promise<EvaluationPeriod> {
    const period = await this.getPeriod(id);
    if (period.workflowState === 'closed') throw new BadRequestException('Un período cerrado no puede editarse; debe reabrirse primero');
    const reason = updatePeriodDto.reason?.trim();
    if (!reason) throw new BadRequestException('Debe indicar el motivo de la modificación');
    const before = { name: period.name, type: period.type, startDate: period.startDate, endDate: period.endDate, isActive: period.isActive };
    const wasActive = period.isActive;

    if (updatePeriodDto.name) period.name = updatePeriodDto.name;
    if (updatePeriodDto.type) period.type = updatePeriodDto.type;
    if (updatePeriodDto.startDate) period.startDate = new Date(updatePeriodDto.startDate);
    if (updatePeriodDto.endDate) period.endDate = new Date(updatePeriodDto.endDate);
    if (updatePeriodDto.isActive !== undefined) period.isActive = updatePeriodDto.isActive;

    if (updatePeriodDto.academicYearId) {
      const academicYear = await this.academicYearsRepository.findOne({
        where: { id: updatePeriodDto.academicYearId }
      });
      if (!academicYear) {
        throw new NotFoundException('Año académico no encontrado');
      }
      period.academicYear = academicYear;
    }

    const saved = await this.evaluationPeriodsRepository.save(period);
    await this.governance.appendAudit({ entityType: 'evaluation_period', entityId: period.id, action: 'metadata_updated', actorUserId: actor?.id || null, academicYearId: period.academicYear?.id, evaluationPeriodId: period.id, reason, previousValue: before, newValue: { name: saved.name, type: saved.type, startDate: saved.startDate, endDate: saved.endDate, isActive: saved.isActive } });

    // Auto-sync expediente when a period transitions from active to closed (fire-and-forget).
    // The .catch() swallows any error so the period update NEVER fails due to this hook.
    if (wasActive && updatePeriodDto.isActive === false) {
      this.triggerExpedienteSync(saved).catch((e) =>
        this.logger?.warn?.(`Sync expediente al cerrar periodo falló (ignorado): ${e?.message}`)
      );
    }

    return saved;
  }

  /** Defensive wrapper — never rethrows. Tolerates the expedientes module being disabled. */
  private async triggerExpedienteSync(period: EvaluationPeriod): Promise<void> {
    try {
      await this.academicRecordsSyncService.syncByPeriodClose(period);
    } catch (e: any) {
      // Swallowed: NotFound if 'expedientes' off, DB errors, etc.
    }
  }

  // ==================== EXPORTACIÓN A EXCEL ====================

  /**
   * Genera un XLSX con las evaluaciones que cumplen los filtros indicados.
   * Filtros soportados: status, teacherId, subjectId, classGroupId, search.
   * (No se filtra por rango de fechas ni por 'type': el endpoint hermano
   * GET /evaluations tampoco los aplica hoy — el listado real no tiene un
   * campo 'type' en el modelo de datos).
   */
  async exportEvaluationsToExcel(filters: {
    status?: string;
    teacherId?: string;
    subjectId?: string;
    classGroupId?: string;
    search?: string;
  }): Promise<Buffer> {
    const qb = this.evaluationsRepository
      .createQueryBuilder('evaluation')
      .leftJoinAndSelect('evaluation.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('studentUser.profile', 'studentProfile')
      .leftJoinAndSelect('evaluation.teacher', 'teacher')
      .leftJoinAndSelect('teacher.user', 'teacherUser')
      .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
      .leftJoinAndSelect('evaluation.subject', 'subject')
      .leftJoinAndSelect('evaluation.period', 'period')
      .leftJoin('student.classGroups', 'classGroup')
      .orderBy('evaluation.createdAt', 'DESC');

    if (filters.status) {
      qb.andWhere('evaluation.status = :status', { status: filters.status });
    }
    if (filters.teacherId) {
      qb.andWhere('teacher.id = :teacherId', { teacherId: filters.teacherId });
    }
    if (filters.subjectId) {
      qb.andWhere('subject.id = :subjectId', { subjectId: filters.subjectId });
    }
    if (filters.classGroupId) {
      qb.andWhere('classGroup.id = :classGroupId', { classGroupId: filters.classGroupId });
    }
    if (filters.search) {
      qb.andWhere(
        '(studentProfile.firstName ILIKE :search OR studentProfile.lastName ILIKE :search OR evaluation.generalObservations ILIKE :search)',
        { search: `%${filters.search}%` },
      );
    }

    const evaluations = await qb.getMany();

    const statusLabels: Record<string, string> = {
      draft: 'Borrador',
      submitted: 'Enviada',
      reviewed: 'Revisada',
      finalized: 'Finalizada',
    };

    const headers = [
      'Estudiante',
      'Profesor',
      'Asignatura',
      'Período',
      'Estado',
      'Puntuación General',
      'Observaciones',
      'Fecha de Creación',
    ];

    const rows = evaluations.map((ev) => [
      ev.student?.user?.profile
        ? `${ev.student.user.profile.firstName} ${ev.student.user.profile.lastName}`
        : '',
      ev.teacher?.user?.profile
        ? `${ev.teacher.user.profile.firstName} ${ev.teacher.user.profile.lastName}`
        : '',
      ev.subject?.name || '',
      ev.period?.name || '',
      statusLabels[ev.status] || ev.status,
      ev.overallScore ?? '',
      ev.generalObservations || '',
      ev.createdAt ? new Date(ev.createdAt).toLocaleDateString('es-ES') : '',
    ]);

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Evaluaciones');
    worksheet.addRows([headers, ...rows]);
    worksheet.columns.forEach((column) => { column.width = 25; });

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async deletePeriod(id: string, actor?: any, reason?: string): Promise<void> {
    const period = await this.getPeriod(id);
    if (period.workflowState === 'closed') throw new BadRequestException('No puede eliminarse un período cerrado');
    if (!reason?.trim()) throw new BadRequestException('Debe indicar el motivo de la eliminación');
    
    // Verificar si hay evaluaciones asociadas
    const evaluationsCount = await this.evaluationsRepository.count({
      where: { period: { id } }
    });

    if (evaluationsCount > 0) {
      throw new BadRequestException('No se puede eliminar el período porque tiene evaluaciones asociadas');
    }

    await this.governance.appendAudit({ entityType: 'evaluation_period', entityId: period.id, action: 'deleted', actorUserId: actor?.id || null, academicYearId: period.academicYear?.id, evaluationPeriodId: period.id, reason, previousValue: { name: period.name, type: period.type, startDate: period.startDate, endDate: period.endDate } });
    await this.evaluationPeriodsRepository.remove(period);
  }
}
