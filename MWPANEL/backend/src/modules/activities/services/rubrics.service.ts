import { Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Not, Brackets, ArrayContains, DataSource, EntityManager } from 'typeorm';
import { Rubric, RubricStatus } from '../entities/rubric.entity';
import { RubricCriterion } from '../entities/rubric-criterion.entity';
import { RubricLevel } from '../entities/rubric-level.entity';
import { RubricCell } from '../entities/rubric-cell.entity';
import { RubricAssessment } from '../entities/rubric-assessment.entity';
import { RubricAssessmentCriterion } from '../entities/rubric-assessment-criterion.entity';
import { Teacher } from '../../teachers/entities/teacher.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { User } from '../../users/entities/user.entity';
import { Activity } from '../entities/activity.entity';
import { ActivityAssessment } from '../entities/activity-assessment.entity';
import { CreateRubricDto } from '../dto/create-rubric.dto';
import { UpdateRubricDto } from '../dto/update-rubric.dto';
import { ImportRubricDto, ImportFormat } from '../dto/import-rubric.dto';
import { ImportRubricWithCompetenciesDto } from '../dto/import-rubric-with-competencies.dto';
import { CreateRubricAssessmentDto, UpdateRubricAssessmentDto } from '../dto/rubric-assessment.dto';
import { RubricUtilsService } from './rubric-utils.service';
import { GradeNotificationsService, RubricNotificationData } from '../../communications/services/grade-notifications.service';
import { SaberAutoEvaluationService } from '../../criterion-assessment/services/saber-auto-evaluation.service';
import { CriterionRollupService } from '../../criterion-assessment/services/criterion-rollup.service';
import { AiSuggestionService } from '../../criterion-knowledge/services/ai-suggestion.service';
import { normalizeWeightsExact } from '../utils/weight-normalize';
import { Competency } from '../../competencies/entities/competency.entity';

@Injectable()
export class RubricsService {
  private readonly logger = new Logger(RubricsService.name);

  constructor(
    @InjectRepository(Rubric)
    private rubricsRepository: Repository<Rubric>,
    @InjectRepository(RubricCriterion)
    private criteriaRepository: Repository<RubricCriterion>,
    @InjectRepository(RubricLevel)
    private levelsRepository: Repository<RubricLevel>,
    @InjectRepository(RubricCell)
    private cellsRepository: Repository<RubricCell>,
    @InjectRepository(RubricAssessment)
    private assessmentsRepository: Repository<RubricAssessment>,
    @InjectRepository(RubricAssessmentCriterion)
    private assessmentCriteriaRepository: Repository<RubricAssessmentCriterion>,
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(SubjectAssignment)
    private subjectAssignmentsRepository: Repository<SubjectAssignment>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Activity)
    private activitiesRepository: Repository<Activity>,
    @InjectRepository(ActivityAssessment)
    private activityAssessmentsRepository: Repository<ActivityAssessment>,
    @InjectRepository(Competency)
    private competenciesRepository: Repository<Competency>,
    private rubricUtilsService: RubricUtilsService,
    private gradeNotificationsService: GradeNotificationsService,
    private dataSource: DataSource,
    private saberAutoEvaluationService: SaberAutoEvaluationService,
    @Inject(forwardRef(() => CriterionRollupService))
    private readonly criterionRollupService: CriterionRollupService,
    private readonly aiSuggestion: AiSuggestionService,
  ) {}

  // ==================== GENERACIÓN DESDE PDF (IA) ====================

  async generateRubricPreviewFromPdf(buffer: Buffer): Promise<any> {
    // 1. Extraer texto del PDF
    let text = '';
    try {
      const pdfParse: any = require('pdf-parse');
      const data = await pdfParse(buffer);
      text = (data?.text || '').trim();
    } catch (e) {
      throw new BadRequestException('No se pudo leer el PDF');
    }
    if (!text) {
      throw new BadRequestException('El PDF no contiene texto legible (¿es una imagen escaneada?)');
    }

    // 2. IA genera criterios + descriptores
    const ai = await this.aiSuggestion.generateRubricFromExamText(text);

    // 3. Bandas fijas
    const levels = [
      { name: 'Nulo', description: '', order: 0, scoreValue: 0, color: '#ff4d4f' },
      { name: 'Mejorable', description: '', order: 1, scoreValue: 2.5, color: '#ff7a45' },
      { name: 'Aceptable', description: '', order: 2, scoreValue: 5, color: '#faad14' },
      { name: 'Bueno', description: '', order: 3, scoreValue: 7.5, color: '#1890ff' },
      { name: 'Excelente', description: '', order: 4, scoreValue: 10, color: '#52c41a' },
    ];
    const n = ai.criteria.length;
    const weights = normalizeWeightsExact(ai.criteria.map((c) => Number((c as any).weight) || 0));
    const criteria = ai.criteria.map((c, i) => ({
      name: c.name,
      description: c.description || '',
      order: i,
      weight: weights[i],
    }));
    // cells FLAT row-major: criterio i × banda j
    const cells: { content: string }[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < levels.length; j++) {
        cells.push({ content: ai.criteria[i].descriptors[j] || '' });
      }
    }

    return {
      name: ai.name,
      criteria,
      levels,
      cells,
      criteriaCount: criteria.length,
      levelsCount: levels.length,
      maxScore: 100,
      isTemplate: false,
      isActive: true,
      isVisibleToFamilies: false,
      status: 'draft',
    };
  }

  // ==================== CRUD RÚBRICAS ====================

  async create(
    createRubricDto: CreateRubricDto,
    userId: string,
    manager?: EntityManager,
  ): Promise<Rubric> {
    const usersRepository = manager?.getRepository(User) || this.usersRepository;
    const teachersRepository = manager?.getRepository(Teacher) || this.teachersRepository;
    const assignmentsRepository = manager?.getRepository(SubjectAssignment) || this.subjectAssignmentsRepository;
    const rubricsRepository = manager?.getRepository(Rubric) || this.rubricsRepository;
    const criteriaRepository = manager?.getRepository(RubricCriterion) || this.criteriaRepository;
    const levelsRepository = manager?.getRepository(RubricLevel) || this.levelsRepository;
    const cellsRepository = manager?.getRepository(RubricCell) || this.cellsRepository;

    // Obtener usuario para verificar rol
    const user = await usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    let teacherId: string;
    if (user.role === 'admin') {
      let assignment: SubjectAssignment | null = null;
      if (createRubricDto.subjectAssignmentId) {
        assignment = await assignmentsRepository.findOne({
          where: { id: createRubricDto.subjectAssignmentId },
        });
        if (!assignment) {
          throw new BadRequestException('La asignación seleccionada no existe');
        }
      }

      teacherId = createRubricDto.teacherId || assignment?.teacherId;
      if (!teacherId) {
        throw new BadRequestException(
          'Debes seleccionar el profesor propietario o una asignación con profesor',
        );
      }
      if (assignment && assignment.teacherId !== teacherId) {
        throw new BadRequestException(
          'El profesor propietario no coincide con el de la asignación',
        );
      }
      const ownerExists = await teachersRepository.exist({ where: { id: teacherId } });
      if (!ownerExists) {
        throw new BadRequestException('El profesor propietario no existe');
      }
    } else {
      // Para teacher, obtener su perfil de profesor
      const teacher = await this.getTeacherByUserId(userId, manager);
      teacherId = teacher.id;
    }
    const totalWeight = createRubricDto.criteria.reduce((sum, c) => sum + c.weight, 0);

    if (!this.rubricUtilsService.validateCriteriaWeights(createRubricDto.criteria)) {
      // Normalizar automáticamente si no suman 1
      createRubricDto.criteria = this.rubricUtilsService.normalizeCriteriaWeights(createRubricDto.criteria);
      const normalizedTotal = createRubricDto.criteria.reduce((sum, c) => sum + c.weight, 0);
    } else {
    }

    // Validar acceso a la asignación de asignatura si se especifica
    if (createRubricDto.subjectAssignmentId && user.role !== 'admin') {
      await this.verifyTeacherSubjectAssignmentAccess(teacherId, createRubricDto.subjectAssignmentId, manager);
    }

    // Crear la rúbrica - excluir arrays de relaciones para evitar cascade duplicado
    const { criteria: _, levels: __, cells: ___, teacherId: ____, ...rubricData } = createRubricDto;
    const rubric = rubricsRepository.create({
      ...rubricData,
      teacherId: teacherId,
      criteriaCount: createRubricDto.criteria.length,
      levelsCount: createRubricDto.levels.length,
      status: RubricStatus.DRAFT,
    });

    const savedRubric = await rubricsRepository.save(rubric);

    // Crear criterios
    const savedCriteria = await Promise.all(
      createRubricDto.criteria.map(async (criterionDto, index) => {
        const criterion = criteriaRepository.create({
          ...criterionDto,
          rubricId: savedRubric.id,
        });
        return await criteriaRepository.save(criterion);
      })
    );

    // Crear niveles
    const savedLevels = await Promise.all(
      createRubricDto.levels.map(async (levelDto, index) => {
        const level = levelsRepository.create({
          ...levelDto,
          rubricId: savedRubric.id,
        });
        return await levelsRepository.save(level);
      })
    );

    // Crear celdas - mapear desde datos parseados usando índices
    const cellsToCreate = [];
    for (let criterionIndex = 0; criterionIndex < savedCriteria.length; criterionIndex++) {
      for (let levelIndex = 0; levelIndex < savedLevels.length; levelIndex++) {
        const cellIndex = criterionIndex * savedLevels.length + levelIndex;
        
        // Obtener contenido de la celda desde los datos parseados
        let cellContent = '';
        if (createRubricDto.cells && createRubricDto.cells[cellIndex]) {
          cellContent = createRubricDto.cells[cellIndex].content;
        }
        
        cellsToCreate.push(cellsRepository.create({
          content: cellContent,
          rubricId: savedRubric.id,
          criterionId: savedCriteria[criterionIndex].id,
          levelId: savedLevels[levelIndex].id,
        }));
      }
    }

    if (cellsToCreate.length > 0) {
      await cellsRepository.save(cellsToCreate);
    }

    // Establecer puntuación máxima estándar (siempre 100 puntos)
    await rubricsRepository.update(savedRubric.id, {
      maxScore: 100
    });

    return this.findOne(savedRubric.id, manager);
  }

  async findAll(userId: string, includeTemplates: boolean = false): Promise<Rubric[]> {

    // Check if user is admin
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    let rubrics: Rubric[];

    if (user.role === 'admin') {
      // Admin can see all rubrics
      rubrics = await this.rubricsRepository.find({
        where: {
          isActive: true,
          ...(includeTemplates ? {} : { isTemplate: false })
        },
        relations: [
          'criteria',
          'levels',
          'cells',
          'subjectAssignment',
          'subjectAssignment.subject',
          'subjectAssignment.classGroup',
          'teacher',
          'teacher.user',
          'teacher.user.profile'
        ],
        order: { createdAt: 'DESC' }
      });
    } else {
      // Regular teacher flow
      const teacher = await this.getTeacherByUserId(userId);

      // Usar consulta directa más simple y confiable
      rubrics = await this.rubricsRepository.find({
        where: {
          teacherId: teacher.id,
          isActive: true,
          ...(includeTemplates ? {} : { isTemplate: false })
        },
        relations: [
          'criteria',
          'levels',
          'cells',
          'subjectAssignment',
          'subjectAssignment.subject',
          'subjectAssignment.classGroup'
        ],
        order: { createdAt: 'DESC' }
      });
    }

    // CRITICAL FIX: Filtrar solo elementos activos en todas las rúbricas y ordenar
    rubrics.forEach(rubric => {
      rubric.criteria = rubric.criteria.filter(c => c.isActive).sort((a, b) => a.order - b.order);
      rubric.levels = rubric.levels.filter(l => l.isActive).sort((a, b) => a.order - b.order);
      rubric.cells = rubric.cells.filter(c => c.isActive);
    });

    return rubrics;
  }

  /**
   * Recalcula la puntuación máxima de una rúbrica existente
   */
  async recalculateMaxScore(id: string, userId: string): Promise<{ rubric: Rubric; previousMaxScore: number }> {
    const rubric = await this.rubricsRepository.findOne({
      where: { id },
      relations: ['criteria', 'levels']
    });

    if (!rubric) {
      throw new NotFoundException('Rúbrica no encontrada');
    }

    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }
    if (user.role !== 'admin') {
      const teacher = await this.getTeacherByUserId(userId);
      if (rubric.teacherId !== teacher.id) {
        throw new ForbiddenException('No tienes permisos para recalcular esta rúbrica');
      }
    }

    const previousMaxScore = rubric.maxScore;

    // Las rúbricas siempre tienen un máximo de 100 puntos
    await this.rubricsRepository.update(id, {
      maxScore: 100
    });

    return { rubric: await this.findOne(id), previousMaxScore };
  }

  /**
   * Recalcula la puntuación máxima de todas las rúbricas existentes
   */
  async recalculateAllMaxScores(): Promise<{ updated: number; results: Array<{id: string; name: string; oldMaxScore: number; newMaxScore: number}> }> {
    const rubrics = await this.rubricsRepository.find({
      where: { isActive: true },
      relations: ['criteria', 'levels']
    });

    const results = [];
    
    for (const rubric of rubrics) {
      const oldMaxScore = rubric.maxScore || 0;
      // Las rúbricas siempre tienen un máximo de 100 puntos
      const standardMaxScore = 100;

      await this.rubricsRepository.update(rubric.id, {
        maxScore: standardMaxScore
      });

      results.push({
        id: rubric.id,
        name: rubric.name,
        oldMaxScore,
        newMaxScore: standardMaxScore
      });
    }

    return {
      updated: results.length,
      results
    };
  }

  async findOne(id: string, manager?: EntityManager): Promise<Rubric> {
    const rubricsRepository = manager?.getRepository(Rubric) || this.rubricsRepository;
    const rubric = await rubricsRepository.findOne({
      where: { id, isActive: true },
      relations: [
        'criteria',
        'criteria.competency',
        'levels',
        'cells',
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup'
      ],
    });

    if (!rubric) {
      throw new NotFoundException('Rúbrica no encontrada');
    }

    // CRITICAL FIX: Filtrar solo criterios, niveles y celdas activos
    // Esto previene duplicados cuando se actualizan pesos
    rubric.criteria = rubric.criteria.filter(c => c.isActive).sort((a, b) => a.order - b.order);
    rubric.levels = rubric.levels.filter(l => l.isActive).sort((a, b) => a.order - b.order);
    rubric.cells = rubric.cells.filter(c => c.isActive);

    return rubric;
  }

  async update(id: string, updateRubricDto: UpdateRubricDto, userId: string): Promise<Rubric> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const rubric = await this.findOne(id);

    // Si es admin, puede editar cualquier rúbrica
    if (user.role !== 'admin') {
      // Si no es admin, verificar que es el propietario
      const teacher = await this.getTeacherByUserId(userId);
      if (rubric.teacherId !== teacher.id) {
        throw new ForbiddenException('No tienes permisos para editar esta rúbrica');
      }
    }

    // La asignatura es una relación académica real, no una etiqueta enviada
    // por el cliente. Validarla también al editar evita que un profesor pueda
    // vincular su rúbrica a una asignación ajena manipulando la petición.
    if (updateRubricDto.subjectAssignmentId !== undefined) {
      const assignment = await this.subjectAssignmentsRepository.findOne({
        where: { id: updateRubricDto.subjectAssignmentId },
      });
      if (!assignment) {
        throw new BadRequestException('La asignatura seleccionada no existe');
      }
      if (assignment.teacherId !== rubric.teacherId) {
        throw new ForbiddenException(
          'La rúbrica solo puede vincularse a una asignatura de su profesor propietario',
        );
      }
      if (user.role !== 'admin') {
        await this.verifyTeacherSubjectAssignmentAccess(
          rubric.teacherId,
          updateRubricDto.subjectAssignmentId,
        );
      }
    }

    // Usar QueryRunner para transacción completa
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Excluir arrays de relaciones para actualización básica primero
      const { criteria, levels, cells, ...updateData } = updateRubricDto;

      // Preparar los datos de actualización
      const finalUpdateData: any = { ...updateData };

      // Si se proporcionan criterios, preparar para actualización completa
      if (criteria && criteria.length > 0) {
        const totalWeightReceived = criteria.reduce((sum, c) => sum + c.weight, 0);

        // Validar y normalizar pesos de criterios
        const isValid = this.rubricUtilsService.validateCriteriaWeights(criteria);

        const normalizedCriteria = isValid
          ? criteria
          : this.rubricUtilsService.normalizeCriteriaWeights(criteria);

        if (!isValid) {
          const totalWeightNormalized = normalizedCriteria.reduce((sum, c) => sum + c.weight, 0);
        }

        // CRITICAL FIX: Obtener criterios existentes ACTIVOS
        const existingCriteria = await queryRunner.manager.find(RubricCriterion, {
          where: { rubricId: id, isActive: true },
          order: { order: 'ASC' },
        });

        // Estrategia: UPDATE en lugar de DELETE+INSERT para evitar duplicados
        for (let i = 0; i < normalizedCriteria.length; i++) {
          const criterionData = normalizedCriteria[i];

          if (i < existingCriteria.length) {
            // ACTUALIZAR criterio existente (por orden)
            const existingCriterion = existingCriteria[i];

            await queryRunner.manager.update(RubricCriterion, existingCriterion.id, {
              name: criterionData.name,
              description: criterionData.description,
              order: criterionData.order ?? i,
              weight: criterionData.weight,
              isActive: true,
            });
          } else {

            const newCriterion = queryRunner.manager.create(RubricCriterion, {
              rubricId: id,
              name: criterionData.name,
              description: criterionData.description,
              order: criterionData.order ?? i,
              weight: criterionData.weight,
              isActive: true,
            });
            await queryRunner.manager.save(RubricCriterion, newCriterion);
          }
        }

        // ELIMINAR criterios sobrantes si se redujo el número
        if (normalizedCriteria.length < existingCriteria.length) {
          for (let i = normalizedCriteria.length; i < existingCriteria.length; i++) {
            await queryRunner.manager.update(
              RubricCriterion,
              existingCriteria[i].id,
              { isActive: false }
            );
          }
        }

        finalUpdateData.criteriaCount = normalizedCriteria.length;
      }

      // Si se proporcionan niveles, preparar para actualización completa
      if (levels && levels.length > 0) {
        // CRITICAL FIX: Obtener niveles existentes ACTIVOS
        const existingLevels = await queryRunner.manager.find(RubricLevel, {
          where: { rubricId: id, isActive: true },
          order: { order: 'ASC' },
        });

        // Estrategia: UPDATE en lugar de DELETE+INSERT para evitar duplicados
        for (let i = 0; i < levels.length; i++) {
          const levelData = levels[i];

          if (i < existingLevels.length) {
            // ACTUALIZAR nivel existente (por orden)
            const existingLevel = existingLevels[i];

            await queryRunner.manager.update(RubricLevel, existingLevel.id, {
              name: levelData.name,
              description: levelData.description,
              order: levelData.order ?? i,
              scoreValue: levelData.scoreValue,
              color: levelData.color,
              isActive: true,
            });
          } else {

            const newLevel = queryRunner.manager.create(RubricLevel, {
              rubricId: id,
              name: levelData.name,
              description: levelData.description,
              order: levelData.order ?? i,
              scoreValue: levelData.scoreValue,
              color: levelData.color,
              isActive: true,
            });
            await queryRunner.manager.save(RubricLevel, newLevel);
          }
        }

        // ELIMINAR niveles sobrantes si se redujo el número
        if (levels.length < existingLevels.length) {
          for (let i = levels.length; i < existingLevels.length; i++) {
            await queryRunner.manager.update(
              RubricLevel,
              existingLevels[i].id,
              { isActive: false }
            );
          }
        }

        finalUpdateData.levelsCount = levels.length;
      }

      // Actualizar datos básicos de la rúbrica
      await queryRunner.manager.update(Rubric, id, finalUpdateData);

      // Regenerar celdas SOLO si el payload trae contenido de celdas.
      // Si `cells` viene vacío/ausente (p.ej. RubricEditor/RubricWeightEditor envían cells:[]),
      // NO tocar las celdas existentes: los ids de criterios/niveles son estables (update in-place),
      // así que las celdas siguen siendo válidas. Evita borrar todos los descriptores al guardar.
      if (criteria && criteria.length > 0 && levels && levels.length > 0 && cells && cells.length > 0) {
        // Eliminar celdas anteriores
        await queryRunner.manager.delete(RubricCell, { rubricId: id });

        // Obtener los criterios y niveles recién creados
        const savedCriteria = await queryRunner.manager.find(RubricCriterion, {
          where: { rubricId: id, isActive: true },
          order: { order: 'ASC' },
        });

        const savedLevels = await queryRunner.manager.find(RubricLevel, {
          where: { rubricId: id, isActive: true },
          order: { order: 'ASC' },
        });

        // Crear celdas para cada combinación criterio-nivel. Empareja el contenido
        // preferentemente por id (criterionId/levelId), y si no, por ÍNDICE row-major
        // (criterio×nivel), igual que create(). Así funciona tanto si el frontend envía
        // ids reales como si envía un array plano en orden (criterios nuevos incluidos).
        const newCells = [];
        for (let ci = 0; ci < savedCriteria.length; ci++) {
          for (let li = 0; li < savedLevels.length; li++) {
            const criterion = savedCriteria[ci];
            const level = savedLevels[li];
            const byId = cells.find(
              c => c.criterionId === criterion.id && c.levelId === level.id
            );
            const byIndex = cells[ci * savedLevels.length + li];
            const content = byId?.content ?? byIndex?.content ?? '';

            newCells.push(
              queryRunner.manager.create(RubricCell, {
                rubricId: id,
                criterionId: criterion.id,
                levelId: level.id,
                content,
              })
            );
          }
        }

        await queryRunner.manager.save(RubricCell, newCells);
      }

      // Commit de la transacción
      await queryRunner.commitTransaction();

      // Retornar la rúbrica actualizada
      return this.findOne(id);
    } catch (error) {
      // Rollback en caso de error
      await queryRunner.rollbackTransaction();
      throw new BadRequestException(
        `Error al actualizar rúbrica: ${error.message}`
      );
    } finally {
      // Liberar el query runner
      await queryRunner.release();
    }
  }

  async remove(id: string, userId: string): Promise<void> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const rubric = await this.findOne(id);

    // Si es admin, puede eliminar cualquier rúbrica
    if (user.role !== 'admin') {
      // Si no es admin, verificar que es el propietario
      const teacher = await this.getTeacherByUserId(userId);
      if (rubric.teacherId !== teacher.id) {
        throw new ForbiddenException('No tienes permisos para eliminar esta rúbrica');
      }
    }

    await this.rubricsRepository.update(id, { isActive: false });
  }

  async publish(id: string, userId: string): Promise<Rubric> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const rubric = await this.findOne(id);
    
    // Si es admin, puede publicar cualquier rúbrica
    if (user.role === 'admin') {
      await this.rubricsRepository.update(id, { status: RubricStatus.ACTIVE });
      return this.findOne(id);
    }
    
    // Si es teacher, solo puede publicar sus propias rúbricas
    const teacher = await this.getTeacherByUserId(userId);
    if (rubric.teacherId !== teacher.id) {
      throw new ForbiddenException('No tienes permisos para publicar esta rúbrica');
    }

    await this.rubricsRepository.update(id, { status: RubricStatus.ACTIVE });
    return this.findOne(id);
  }

  // ==================== IMPORTACIÓN DESDE CHATGPT ====================

  async previewImportFromChatGPT(format: string, data: string): Promise<any> {
    let parsedData;
    try {
      if (format === ImportFormat.MARKDOWN) {
        parsedData = this.rubricUtilsService.parseMarkdownTable(data);
      } else if (format === ImportFormat.CSV) {
        parsedData = this.rubricUtilsService.parseCSVTable(data);
      } else {
        throw new BadRequestException('Formato de importación no soportado');
      }
    } catch (error) {
      throw new BadRequestException(`Error al parsear los datos: ${error.message}`);
    }

    // Retornar datos parseados para vista previa
    return {
      criteria: parsedData.criteria,
      levels: parsedData.levels,
      cells: parsedData.cells,
      criteriaCount: parsedData.criteria.length,
      levelsCount: parsedData.levels.length,
      maxScore: 100,
      isTemplate: false,
      isActive: true,
      isVisibleToFamilies: false,
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  async importFromChatGPT(
    importDto: ImportRubricDto,
    userId: string,
    manager?: EntityManager,
  ): Promise<Rubric> {
    let parsedData;
    try {
      if (importDto.format === ImportFormat.MARKDOWN) {
        parsedData = this.rubricUtilsService.parseMarkdownTable(importDto.data);
      } else if (importDto.format === ImportFormat.CSV) {
        parsedData = this.rubricUtilsService.parseCSVTable(importDto.data);
      } else {
        throw new BadRequestException('Formato de importación no soportado');
      }
    } catch (error) {
      throw new BadRequestException(`Error al parsear los datos: ${error.message}`);
    }

    // Crear DTO para la rúbrica - sin celdas, se generarán automáticamente
    const createRubricDto: CreateRubricDto = {
      name: importDto.name,
      description: importDto.description,
      isTemplate: importDto.isTemplate || false,
      isVisibleToFamilies: importDto.isVisibleToFamilies || false,
      subjectAssignmentId: importDto.subjectAssignmentId,
      teacherId: importDto.teacherId,
      maxScore: 100,
      importSource: importDto.format,
      originalImportData: importDto.data,
      criteria: parsedData.criteria,
      levels: parsedData.levels,
      cells: [], // Vacío - se generarán automáticamente
    };

    // Crear la rúbrica base
    const createdRubric = await this.create(createRubricDto, userId, manager);
    
    // Actualizar el contenido de las celdas con los datos parseados
    return this.updateCellsContent(createdRubric.id, parsedData.cells, manager);
  }

  /**
   * Actualizar el contenido de las celdas de una rúbrica con datos parseados
   */
  private async updateCellsContent(
    rubricId: string,
    parsedCells: any[],
    manager?: EntityManager,
  ): Promise<Rubric> {
    const cellsRepository = manager?.getRepository(RubricCell) || this.cellsRepository;
    const rubric = await this.findOne(rubricId, manager);
    
    // Ordenar criterios y niveles para mapeo correcto
    const sortedCriteria = rubric.criteria.sort((a, b) => a.order - b.order);
    const sortedLevels = rubric.levels.sort((a, b) => a.order - b.order);
    
    // Actualizar el contenido de las celdas
    for (let criterionIndex = 0; criterionIndex < sortedCriteria.length; criterionIndex++) {
      for (let levelIndex = 0; levelIndex < sortedLevels.length; levelIndex++) {
        const cellIndex = criterionIndex * sortedLevels.length + levelIndex;
        
        if (parsedCells[cellIndex]) {
          const criterion = sortedCriteria[criterionIndex];
          const level = sortedLevels[levelIndex];
          
          // Buscar la celda correspondiente
          const cell = rubric.cells.find(c => 
            c.criterionId === criterion.id && c.levelId === level.id
          );
          
          if (cell) {
            // Actualizar el contenido de la celda
            await cellsRepository.update(cell.id, {
              content: parsedCells[cellIndex].content
            });
          }
        }
      }
    }
    
    // Devolver la rúbrica actualizada
    return this.findOne(rubricId, manager);
  }

  // ==================== EVALUACIONES CON RÚBRICAS ====================

  async createAssessment(createDto: CreateRubricAssessmentDto): Promise<RubricAssessment> {
    const rubric = await this.findOne(createDto.rubricId);

    // Validar que todos los criterios estén evaluados
    const rubricCriteriaIds = rubric.criteria.map(c => c.id);
    const assessedCriteriaIds = createDto.criterionAssessments.map(ca => ca.criterionId);

    if (rubricCriteriaIds.length !== assessedCriteriaIds.length ||
        !rubricCriteriaIds.every(id => assessedCriteriaIds.includes(id))) {
      throw new BadRequestException('Debe evaluar todos los criterios de la rúbrica');
    }

    // Crear evaluación principal
    const assessment = this.assessmentsRepository.create({
      activityAssessmentId: createDto.activityAssessmentId,
      rubricId: createDto.rubricId,
      studentId: createDto.studentId,
      comments: createDto.comments,
      totalScore: 0, // Se calculará después
      maxPossibleScore: 0,
      percentage: 0,
      isComplete: true,
    });

    const savedAssessment = await this.assessmentsRepository.save(assessment);

    // Crear evaluaciones por criterio
    const criterionAssessments = [];
    
    // Calculate the maximum possible level value for correct percentage calculation
    const maxPossibleLevelValue = Math.max(...rubric.levels.map(level => level.scoreValue));
    
    for (const criterionDto of createDto.criterionAssessments) {
      const criterion = rubric.criteria.find(c => c.id === criterionDto.criterionId);
      const level = rubric.levels.find(l => l.id === criterionDto.levelId);
      const cell = rubric.cells.find(c => c.id === criterionDto.cellId);

      if (!criterion || !level || !cell) {
        throw new BadRequestException('Criterio, nivel o celda no válidos');
      }

      // FIXED: Calculate weighted score correctly using percentage-based calculation
      // Instead of: level.scoreValue * criterion.weight
      // Use: (level.scoreValue / maxPossibleLevelValue) * criterion.weight
      const percentageScore = level.scoreValue / maxPossibleLevelValue;
      const correctWeightedScore = percentageScore * criterion.weight;

      const criterionAssessment = this.assessmentCriteriaRepository.create({
        rubricAssessmentId: savedAssessment.id,
        criterionId: criterion.id,
        levelId: level.id,
        cellId: cell.id,
        score: level.scoreValue,
        weightedScore: correctWeightedScore,
        comments: criterionDto.comments,
      });

      criterionAssessments.push(criterionAssessment);
    }

    await this.assessmentCriteriaRepository.save(criterionAssessments);

    // Calcular puntuación total
    const scoreCalculation = this.rubricUtilsService.calculateRubricScore(
      criterionAssessments.map(ca => ({
        criterion: rubric.criteria.find(c => c.id === ca.criterionId),
        selectedLevel: rubric.levels.find(l => l.id === ca.levelId),
      })),
      rubric.maxScore,
      rubric.levels // Pass all available levels for correct percentage calculation
    );

    // Actualizar puntuaciones
    await this.assessmentsRepository.update(savedAssessment.id, {
      totalScore: scoreCalculation.totalScore,
      maxPossibleScore: scoreCalculation.maxPossibleScore,
      percentage: scoreCalculation.percentage,
    });

    // Motor de auto-evaluación de saberes + derivación de criterios LOMLOE (nuevos hooks —
    // esta vía de calificación no tenía ninguno hasta ahora, a diferencia de las de Tareas
    // y de assessStudent/bulkAssess). Orden crítico: saberes PRIMERO, criterios DESPUÉS
    // (ver commit 455596b — el orden inverso deja los criterios sin reflejar los saberes).
    const activityAssessment = await this.activityAssessmentsRepository.findOne({ where: { id: createDto.activityAssessmentId } });
    if (activityAssessment) {
      try {
        await this.saberAutoEvaluationService.autoEvaluateForWork({
          workId: activityAssessment.activityId,
          workType: 'activity',
          studentId: createDto.studentId,
          overallPercentage: scoreCalculation.percentage,
          rubricCriteriaScores: criterionAssessments.map((ca) => ({ criterionId: ca.criterionId, score: ca.score })),
          maxLevelScoreValue: maxPossibleLevelValue,
        });
      } catch (e) {
        this.logger.warn(`Auto-evaluación de saberes (rubrica actividad, activityAssessmentId=${createDto.activityAssessmentId}) falló: ${(e as any)?.message}`);
      }
      await this.deriveActivityCriteriaSafe(activityAssessment.activityId, createDto.studentId);
    }

    // Obtener la evaluación completa con todas las relaciones
    const fullAssessment = await this.getAssessment(savedAssessment.id);

    // Enviar notificación a las familias
    try {
      await this.sendRubricNotificationToFamilies(fullAssessment, rubric, criterionAssessments);
    } catch (notificationError) {
    }

    return fullAssessment;
  }

  async getAssessment(id: string): Promise<RubricAssessment> {
    const assessment = await this.assessmentsRepository.findOne({
      where: { id, isActive: true },
      relations: [
        'rubric',
        'rubric.criteria',
        'rubric.levels',
        'rubric.cells',
        'student',
        'student.user',
        'student.user.profile',
        'activityAssessment',
        'activityAssessment.activity',
        'activityAssessment.activity.teacher',
        'activityAssessment.activity.teacher.user',
        'activityAssessment.activity.teacher.user.profile',
        'activityAssessment.activity.subjectAssignment',
        'activityAssessment.activity.subjectAssignment.subject',
        'criterionAssessments',
        'criterionAssessments.criterion',
        'criterionAssessments.selectedLevel',
        'criterionAssessments.selectedCell',
      ],
    });

    if (!assessment) {
      throw new NotFoundException('Evaluación con rúbrica no encontrada');
    }

    return assessment;
  }

  // ==================== MÉTODOS HELPER ====================

  private async getTeacherByUserId(userId: string, manager?: EntityManager): Promise<Teacher> {
    const teachersRepository = manager?.getRepository(Teacher) || this.teachersRepository;
    const teacher = await teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user']
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado para este usuario');
    }

    return teacher;
  }

  private async verifyTeacherSubjectAssignmentAccess(
    teacherId: string,
    subjectAssignmentId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const assignmentsRepository = manager?.getRepository(SubjectAssignment) || this.subjectAssignmentsRepository;
    const assignment = await assignmentsRepository.findOne({
      where: { id: subjectAssignmentId, teacher: { id: teacherId } },
    });

    if (!assignment) {
      throw new ForbiddenException('No tienes acceso a esta asignación de asignatura');
    }
  }

  // SP-B2 Fase 2 (extendido a rúbricas): recalcula (roll-up saberes+nota) los criterios LOMLOE
  // atados a una actividad para un alumno (fail-soft). Mismo patrón que
  // ActivitiesService.deriveActivityCriteriaSafe.
  private async deriveActivityCriteriaSafe(activityId: string, studentId: string): Promise<void> {
    try {
      const activity = await this.activitiesRepository.findOne({ where: { id: activityId }, relations: ['evaluationCriteria'] });
      if (!activity) return;
      const criterionIds = (activity.evaluationCriteria || []).map((c) => c.id);
      if (criterionIds.length === 0) return;
      await this.criterionRollupService.rollupForWork({
        studentId,
        subjectAssignmentId: activity.subjectAssignmentId,
        criterionIds,
        referenceDate: activity.assignedDate || new Date(),
      });
    } catch (e) {
      this.logger.warn(`Derivación de criterios (activity=${activityId}, student=${studentId}) falló: ${e?.message}`);
    }
  }

  // ==================== MÉTODOS PARA COMPARTIR RÚBRICAS ====================

  async shareRubric(rubricId: string, teacherIds: string[], userId: string): Promise<Rubric> {
    const teacher = await this.getTeacherByUserId(userId);
    
    // Verificar que la rúbrica existe y pertenece al profesor actual
    const rubric = await this.rubricsRepository.findOne({
      where: { id: rubricId, teacherId: teacher.id },
      relations: ['teacher']
    });

    if (!rubric) {
      throw new NotFoundException('Rúbrica no encontrada o no tienes permisos para compartirla');
    }

    // Verificar que los profesores existen
    const targetTeachers = await this.teachersRepository.findBy({ 
      id: In(teacherIds) 
    });

    if (targetTeachers.length !== teacherIds.length) {
      throw new BadRequestException('Algunos profesores especificados no existen');
    }

    // Añadir profesores a la lista de compartidos (evitar duplicados)
    const currentSharedWith = rubric.sharedWith || [];
    const newSharedWith = [...new Set([...currentSharedWith, ...teacherIds])];

    rubric.sharedWith = newSharedWith;
    return await this.rubricsRepository.save(rubric);
  }

  async unshareRubric(rubricId: string, teacherIds: string[], userId: string): Promise<Rubric> {
    const teacher = await this.getTeacherByUserId(userId);
    
    // Verificar que la rúbrica existe y pertenece al profesor actual
    const rubric = await this.rubricsRepository.findOne({
      where: { id: rubricId, teacherId: teacher.id },
    });

    if (!rubric) {
      throw new NotFoundException('Rúbrica no encontrada o no tienes permisos para modificarla');
    }

    // Remover profesores de la lista de compartidos
    const currentSharedWith = rubric.sharedWith || [];
    rubric.sharedWith = currentSharedWith.filter(id => !teacherIds.includes(id));

    return await this.rubricsRepository.save(rubric);
  }

  async getColleagues(userId: string): Promise<any[]> {
    const teacher = await this.getTeacherByUserId(userId);
    
    // Obtener todos los profesores excepto el actual
    const colleagues = await this.teachersRepository.find({
      where: { id: Not(teacher.id) },
      relations: ['user', 'user.profile'],
      select: {
        id: true,
        user: {
          id: true,
          email: true,
          profile: {
            firstName: true,
            lastName: true
          }
        }
      }
    });

    return colleagues.map(colleague => ({
      id: colleague.id,
      name: `${colleague.user.profile.firstName} ${colleague.user.profile.lastName}`,
      email: colleague.user.email
    }));
  }

  async getSharedWithMe(userId: string): Promise<Rubric[]> {
    try {
      
      // Check if user is admin
      const user = await this.usersRepository.findOne({ where: { id: userId } });
      if (!user) {
        throw new NotFoundException('Usuario no encontrado');
      }
      
      if (user.role === 'admin') {
        // Admin can see all rubrics that have been shared (non-empty sharedWith array)
        const sharedRubrics = await this.rubricsRepository.find({
          where: { 
            isActive: true,
          },
          relations: [
            'criteria',
            'levels', 
            'cells',
            'subjectAssignment',
            'subjectAssignment.subject',
            'subjectAssignment.classGroup',
            'teacher',
            'teacher.user',
            'teacher.user.profile'
          ],
          order: { updatedAt: 'DESC' }
        });
        
        // Filter only rubrics that have been shared (sharedWith is not empty)
        const filteredRubrics = sharedRubrics.filter(rubric => 
          rubric.sharedWith && rubric.sharedWith.length > 0
        );
        return filteredRubrics.map((rubric) => ({
          ...rubric,
          sharedByTeacher: rubric.teacher,
        }));
      } else {
        // Regular teacher flow
        const teacher = await this.getTeacherByUserId(userId);
      
      // Buscar rúbricas donde el teacherId del profesor actual esté en el array sharedWith
      const sharedRubrics = await this.rubricsRepository.find({
        where: { 
          isActive: true,
          sharedWith: ArrayContains([teacher.id])
        },
        relations: [
          'criteria',
          'levels', 
          'cells',
          'subjectAssignment',
          'subjectAssignment.subject',
          'subjectAssignment.classGroup',
          'teacher',
          'teacher.user',
          'teacher.user.profile'
        ],
        order: { updatedAt: 'DESC' }
      });

        // Exponer la identidad real del autor. No se inventa una fecha de
        // compartición: el modelo actual no almacena ese dato.
        return sharedRubrics.map(rubric => ({
          ...rubric,
          sharedByTeacher: rubric.teacher,
        }));
      }
    } catch (error) {
      throw error;
    }
  }

  // ==================== MÉTODOS PARA COMPETENCIAS ====================

  /**
   * Obtiene sugerencias de competencias para criterios usando análisis de texto
   */
  async getCompetencySuggestions(criteria: string[], userId: string): Promise<any> {
    try {
      // Obtener el profesor y su nivel educativo
      const teacher = await this.getTeacherByUserId(userId);
      
      // Obtener todas las competencias disponibles para el nivel educativo del profesor
      // (Esto requeriría obtener el nivel educativo de las asignaturas del profesor)
      const competencies = await this.getAvailableCompetencies(teacher.id);

      // Analizar cada criterio y sugerir competencias
      const suggestions = await Promise.all(
        criteria.map(async (criterion, index) => {
          const suggested = await this.analyzeTextForCompetencies(criterion, competencies);
          return {
            criterionIndex: index,
            criterionText: criterion,
            suggestions: suggested
          };
        })
      );

      return {
        criteria,
        suggestions,
        totalCompetencies: competencies.length
      };
    } catch (error) {
      throw new BadRequestException('Error al generar sugerencias de competencias');
    }
  }

  /**
   * Vista previa de rúbrica con competencias
   */
  async previewImportWithCompetencies(dto: any, userId: string): Promise<any> {
    try {
      
      // Esta función siempre usa parsing con competencias (endpoint específico)
      let basePreview;
      // Force competencies parsing since this is the competencies-specific endpoint
      const shouldUseCompetencies = dto.includeCompetencies !== false;
      
      if (shouldUseCompetencies) {
        let parsedData;
        try {
          if (dto.format === ImportFormat.MARKDOWN) {
            parsedData = this.rubricUtilsService.parseMarkdownTableWithCompetencies(dto.data);
          } else if (dto.format === ImportFormat.CSV) {
            parsedData = this.rubricUtilsService.parseCSVTableWithCompetencies(dto.data);
          } else {
            throw new BadRequestException('Formato de importación no soportado');
          }
        } catch (error) {
          throw new BadRequestException(`Error al parsear los datos con competencias: ${error.message}`);
        }

        // Crear vista previa similar a previewImportFromChatGPT pero con datos de competencias
        basePreview = {
          criteria: parsedData.criteria,
          levels: parsedData.levels,
          cells: parsedData.cells,
          criteriaCount: parsedData.criteria.length,
          levelsCount: parsedData.levels.length,
          maxScore: 100,
          isTemplate: false,
          isActive: true,
          isVisibleToFamilies: false,
          status: 'draft',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      } else {
        // Si no incluye competencias, usar la función normal
        basePreview = await this.previewImportFromChatGPT(dto.format, dto.data);
        return { ...basePreview };
      }

      // Si incluye competencias, procesarlas
      let competencyMappings = dto.competencyMappings || [];
      
      // Si no hay mapeos manuales y se solicita mapeo automático
      if (competencyMappings.length === 0 && dto.useAutomaticMapping !== false) {
        const criteriaTexts = basePreview.criteria?.map(c => c.name) || [];
        const suggestions = await this.getCompetencySuggestions(criteriaTexts, userId);
        
        // Tomar la mejor sugerencia para cada criterio
        competencyMappings = suggestions.suggestions.map((suggestion, index) => ({
          criterionIndex: index,
          competencyId: suggestion.suggestions[0]?.competencyId,
          confidence: suggestion.suggestions[0]?.confidence || 0
        })).filter(mapping => mapping.competencyId);
      }

      return {
        ...basePreview,
        // usesCompetencies: true,
        competencyMappings,
        mappingMethod: dto.useAutomaticMapping ? 'automatic' : 'manual'
      };
    } catch (error) {
      throw new BadRequestException('Error al generar vista previa con competencias');
    }
  }

  /**
   * Importar rúbrica con competencias asociadas
   */
  async importWithCompetencies(dto: any, userId: string): Promise<Rubric> {
    // USAR TRANSACCIÓN PARA GARANTIZAR ATOMICIDAD
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    
    try {
      let rubric;
      
      if (dto.includeCompetencies) {
        
        let parsedData;
        try {
          if (dto.format === ImportFormat.MARKDOWN) {
            parsedData = this.rubricUtilsService.parseMarkdownTableWithCompetencies(dto.data);
          } else if (dto.format === ImportFormat.CSV) {
            parsedData = this.rubricUtilsService.parseCSVTableWithCompetencies(dto.data);
          } else {
            throw new BadRequestException('Formato de importación no soportado');
          }
        } catch (error) {
          throw new BadRequestException(`Error al parsear los datos con competencias: ${error.message}`);
        }

        // Crear DTO para la rúbrica con competencias
        const createRubricDto: CreateRubricDto = {
          name: dto.name,
          description: dto.description,
          isTemplate: dto.isTemplate || false,
          isVisibleToFamilies: dto.isVisibleToFamilies || false,
          subjectAssignmentId: dto.subjectAssignmentId,
          teacherId: dto.teacherId,
          maxScore: 100,
          importSource: dto.format,
          originalImportData: dto.data,
          criteria: parsedData.criteria,
          levels: parsedData.levels,
          cells: [], // Vacío - se generarán automáticamente
        };

        // Crear la rúbrica base usando el método normal DENTRO DE LA TRANSACCIÓN
        rubric = await this.create(createRubricDto, userId, queryRunner.manager);
        
        // Actualizar el contenido de las celdas con los datos parseados
        rubric = await this.updateCellsContent(rubric.id, parsedData.cells, queryRunner.manager);
        
      } else {
        
        // Si no incluye competencias, usar la función normal
        const baseImportDto = {
          name: dto.name,
          description: dto.description,
          format: dto.format,
          data: dto.data,
          isTemplate: dto.isTemplate,
          isVisibleToFamilies: dto.isVisibleToFamilies,
          subjectAssignmentId: dto.subjectAssignmentId
        };

        rubric = await this.importFromChatGPT(
          { ...baseImportDto, teacherId: dto.teacherId },
          userId,
          queryRunner.manager,
        );
      }

      // Si incluye competencias, actualizar los criterios con las competencias
      if (dto.includeCompetencies && dto.competencyMappings) {
        
        // SMART FIX: Auto-generar criterionIndex si no existe
        const fixedMappings = dto.competencyMappings.map((mapping, index) => ({
          ...mapping,
          criterionIndex: mapping.criterionIndex !== undefined ? mapping.criterionIndex : index
        }));
        const mappingsWithValidUUIDs = await this.convertCompetencyMappingsToUUIDs(
          fixedMappings,
          queryRunner.manager,
        );
        await this.assignCompetenciesToCriteria(
          rubric.id,
          mappingsWithValidUUIDs,
          queryRunner.manager,
        );
        
        // Marcar la rúbrica como que usa competencias (TODO: agregar columna usesCompetencies)
        // await this.rubricsRepository.update(rubric.id, { usesCompetencies: true });
      }
      
      // COMMIT DE LA TRANSACCIÓN SOLO SI TODO FUE EXITOSO
      await queryRunner.commitTransaction();

      // Retornar la rúbrica actualizada con las relaciones de competencias
      return this.findOne(rubric.id);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      
      // Re-lanzar el error con información detallada
      throw new BadRequestException(`Error al importar rúbrica con competencias: ${error.message}`);
    } finally {
      // Liberar el query runner
      await queryRunner.release();
    }
  }

  // ==================== MÉTODOS AUXILIARES PARA COMPETENCIAS ====================

  /**
   * Obtiene competencias disponibles para un profesor
   */
  private async getAvailableCompetencies(teacherId: string): Promise<any[]> {
    const assignments = await this.subjectAssignmentsRepository.find({
      where: { teacherId },
      relations: ['subject', 'subject.course', 'subject.course.cycle', 'subject.course.cycle.educationalLevel'],
    });
    const educationalLevelIds = Array.from(new Set(
      assignments
        .map(assignment => assignment.subject?.course?.cycle?.educationalLevel?.id)
        .filter((id): id is string => Boolean(id)),
    ));

    if (educationalLevelIds.length === 0) {
      return [];
    }

    return this.competenciesRepository.find({
      where: { educationalLevel: { id: In(educationalLevelIds) } },
      relations: ['educationalLevel'],
      order: { code: 'ASC' },
    });
  }

  /**
   * Analiza texto para sugerir competencias usando análisis semántico básico
   */
  private async analyzeTextForCompetencies(text: string, availableCompetencies: any[]): Promise<any[]> {
    // Implementación básica usando palabras clave
    const textLower = text.toLowerCase();
    const suggestions = [];

    for (const competency of availableCompetencies) {
      let confidence = 0;
      
      // Análisis básico por palabras clave
      if (competency.code === 'CCL' && (textLower.includes('comunicación') || textLower.includes('escritura') || textLower.includes('redacción') || textLower.includes('expresión'))) {
        confidence = 0.8;
      } else if (competency.code === 'STEM' && (textLower.includes('matemática') || textLower.includes('cálculo') || textLower.includes('problema') || textLower.includes('lógica'))) {
        confidence = 0.7;
      } else if (competency.code === 'CD' && (textLower.includes('digital') || textLower.includes('tecnología') || textLower.includes('informática'))) {
        confidence = 0.9;
      }

      if (confidence > 0.5) {
        suggestions.push({
          competencyId: competency.id,
          competencyName: competency.name,
          competencyCode: competency.code,
          confidence,
          matchReason: `Análisis semántico de: "${text}"`
        });
      }
    }

    return suggestions.sort((a, b) => b.confidence - a.confidence);
  }

  /**
   * Convierte códigos de competencias a UUIDs válidos de la base de datos
   */
  private async convertCompetencyMappingsToUUIDs(
    competencyMappings: any[],
    manager?: EntityManager,
  ): Promise<any[]> {
    try {
      // Obtener todas las competencias de la base de datos
      const allCompetencies = await (manager || this.dataSource.manager).query(`
        SELECT id, code, name FROM competencies ORDER BY code
      `);
      
      // Crear un mapa de código a UUID
      const competencyCodeToUUID = {};
      allCompetencies.forEach(comp => {
        competencyCodeToUUID[comp.code] = comp.id;
      });
      
      // Convertir los mappings
      const convertedMappings = [];
      for (const mapping of competencyMappings) {
        const { competencyId, ...rest } = mapping;
        
        // Extraer el código de competencia del competencyId
        // Puede venir como "cd-1", "CD", "ccl-1", "CCL", etc.
        let competencyCode = competencyId;
        
        // Si contiene un guión, tomar solo la parte antes del guión
        if (competencyCode.includes('-')) {
          competencyCode = competencyCode.split('-')[0];
        }
        
        // Convertir a mayúsculas para hacer match
        competencyCode = competencyCode.toUpperCase();
        
        // Buscar el UUID correspondiente
        const uuid = competencyCodeToUUID[competencyCode];
        
        if (uuid) {
          convertedMappings.push({
            ...rest,
            competencyId: uuid
          });
        } else {
          // Skip this mapping if no UUID found
        }
      }
      
      return convertedMappings;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Asigna competencias a criterios de una rúbrica
   */
  private async assignCompetenciesToCriteria(
    rubricId: string,
    competencyMappings: any[],
    manager?: EntityManager,
  ): Promise<void> {
    try {
      const criteriaRepository = manager?.getRepository(RubricCriterion) || this.criteriaRepository;
      // Obtener los criterios de la rúbrica
      const criteria = await criteriaRepository.find({
        where: { rubricId },
        order: { order: 'ASC' }
      });

      // Asignar competencias según los mapeos
      for (const mapping of competencyMappings) {
        const criterion = criteria[mapping.criterionIndex];
        if (criterion) {
          await criteriaRepository.update(criterion.id, {
            competencyId: mapping.competencyId
          });
        }
      }
    } catch (error) {
      throw error;
    }
  }

  /**
   * Enviar notificación de evaluación de rúbrica a las familias
   */
  private async sendRubricNotificationToFamilies(
    assessment: RubricAssessment,
    rubric: Rubric,
    criterionAssessments: any[]
  ): Promise<void> {
    try {
      // Obtener datos del estudiante y profesor
      const student = assessment.student;
      if (!student || !student.user) {
        return;
      }

      const activity = assessment.activityAssessment?.activity;
      const teacherProfile = activity?.teacher?.user?.profile;
      const teacherName = `${teacherProfile?.firstName || ''} ${teacherProfile?.lastName || ''}`.trim();
      const subjectName = activity?.subjectAssignment?.subject?.name;
      const activityName = activity?.name;
      if (!teacherName || !subjectName || !activityName) {
        this.logger.warn(
          `No se envió la notificación de rúbrica ${assessment.id}: falta contexto académico real`,
        );
        return;
      }

      // Las evaluaciones de rúbrica están normalizadas internamente a 0-100.
      const passingThreshold = 50;
      const isPassing = assessment.percentage >= passingThreshold;

      // Preparar resultados por criterio
      const criteriaResults = criterionAssessments.map(ca => {
        const criterion = rubric.criteria.find(c => c.id === ca.criterionId);
        const level = rubric.levels.find(l => l.id === ca.levelId);
        
        return {
          criterionName: criterion?.name || 'Criterio desconocido',
          levelName: level?.name || 'Nivel desconocido',
          score: ca.score || 0,
          weight: criterion?.weight || 0,
        };
      });

      // Preparar datos de notificación
      const notificationData: RubricNotificationData = {
        assessmentId: assessment.id,
        studentId: student.id,
        studentFullName: `${student.user.profile?.firstName || ''} ${student.user.profile?.lastName || ''}`.trim(),
        subjectName,
        activityName,
        rubricName: rubric.name,
        totalScore: assessment.totalScore,
        maxPossibleScore: assessment.maxPossibleScore,
        percentage: assessment.percentage,
        teacherName,
        comments: assessment.comments,
        isPassing: isPassing,
        criteriaResults: criteriaResults,
        assessmentDate: new Date().toISOString(),
      };

      // Enviar notificación
      await this.gradeNotificationsService.notifyRubricAssessment(notificationData);

    } catch (error) {
      throw error;
    }
  }
}
