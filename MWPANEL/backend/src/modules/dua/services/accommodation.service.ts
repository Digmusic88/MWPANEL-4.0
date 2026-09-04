/**
 * @service: AccommodationService
 * @module: DUA
 * @description: Servicio para gestión de acomodaciones DUA
 * @features: CRUD acomodaciones, flujo de aprobación, efectividad
 */

import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { DuaAccommodation, AccommodationStatus } from '../entities/dua-accommodation.entity';
import { AccommodationEffectiveness } from '../entities/accommodation-effectiveness.entity';
import { DuaProfile } from '../entities/dua-profile.entity';
import { Teacher } from '../../teachers/entities/teacher.entity';

@Injectable()
export class AccommodationService {
  private readonly logger = new Logger(AccommodationService.name);

  constructor(
    @InjectRepository(DuaAccommodation)
    private accommodationRepository: Repository<DuaAccommodation>,
    @InjectRepository(AccommodationEffectiveness)
    private effectivenessRepository: Repository<AccommodationEffectiveness>,
    @InjectRepository(DuaProfile)
    private duaProfileRepository: Repository<DuaProfile>,
    @InjectRepository(Teacher)
    private teacherRepository: Repository<Teacher>,
  ) {}

  /**
   * Crear una nueva acomodación
   */
  async createAccommodation(data: any, createdBy: string): Promise<DuaAccommodation> {
    // Verificar que el estudiante existe a través del perfil DUA
    const duaProfile = await this.duaProfileRepository.findOne({
      where: { studentId: data.studentId },
    });

    if (!duaProfile) {
      throw new NotFoundException('Estudiante no encontrado o sin perfil DUA');
    }

    let requestingTeacher = await this.teacherRepository.findOne({
      where: { user: { id: createdBy } },
    });
    if (!requestingTeacher && data.requestedById) {
      requestingTeacher = await this.teacherRepository.findOne({ where: { id: data.requestedById } });
    }
    if (!requestingTeacher) {
      throw new BadRequestException('La acomodación debe estar vinculada a un profesor válido');
    }

    const accommodation = this.accommodationRepository.create({
      ...data,
      requestedById: requestingTeacher.id,
      status: AccommodationStatus.PENDING,
    });

    const savedAccommodation = await this.accommodationRepository.save(accommodation) as unknown as DuaAccommodation;

    this.logger.log(`Acomodación creada: ${savedAccommodation.id} por usuario ${createdBy}`);

    return await this.loadAccommodation(savedAccommodation.id);
  }

  /**
   * Obtener todas las acomodaciones con filtros
   */
  async findAllAccommodations(filters: any): Promise<{
    data: DuaAccommodation[];
    total: number;
    page: number;
    limit: number;
  }> {
    const { page = 1, limit = 20, ...where } = filters;

    const queryBuilder = this.accommodationRepository.createQueryBuilder('accommodation')
      .leftJoinAndSelect('accommodation.student', 'student');

    // Aplicar filtros
    if (where.studentId) {
      queryBuilder.andWhere('accommodation.studentId = :studentId', { 
        studentId: where.studentId 
      });
    }

    if (where.requestedById) {
      queryBuilder.andWhere('accommodation.requestedById = :requestedById', { 
        requestedById: where.requestedById 
      });
    }
    if (where.requestedByUserId) {
      queryBuilder
        .innerJoin('accommodation.requestedBy', 'requestingTeacher')
        .andWhere('requestingTeacher.userId = :requestedByUserId', {
          requestedByUserId: where.requestedByUserId,
        });
    }

    if (where.status) {
      queryBuilder.andWhere('accommodation.status = :status', { 
        status: where.status 
      });
    }

    if (where.type) {
      queryBuilder.andWhere('accommodation.type = :type', { 
        type: where.type 
      });
    }

    // Paginación
    queryBuilder
      .skip((page - 1) * limit)
      .take(limit)
      .orderBy('accommodation.createdAt', 'DESC');

    const [data, total] = await queryBuilder.getManyAndCount();

    return { data, total, page, limit };
  }

  /**
   * Obtener una acomodación por ID
   */
  private async loadAccommodation(id: string): Promise<DuaAccommodation> {
    const accommodation = await this.accommodationRepository.findOne({
      where: { id },
      relations: [
        'student',
        'subject',
        'requestedBy',
        'requestedBy.user',
        'effectivenessRecords',
      ],
    });

    if (!accommodation) {
      throw new NotFoundException('Acomodación no encontrada');
    }

    return accommodation;
  }

  async findOneAccommodation(id: string, actorUserId: string, isAdmin: boolean): Promise<DuaAccommodation> {
    const accommodation = await this.loadAccommodation(id);
    this.assertActorCanAccess(accommodation, actorUserId, isAdmin);
    return accommodation;
  }

  /**
   * Actualizar una acomodación
   */
  async updateAccommodation(
    id: string,
    updateData: any,
    userId: string,
    isAdmin: boolean,
  ): Promise<DuaAccommodation> {
    const accommodation = await this.findOneAccommodation(id, userId, isAdmin);

    // Actualizar campos
    Object.assign(accommodation, updateData);
    // accommodation.lastModifiedById = userId; // Campo no existe en BD

    await this.accommodationRepository.save(accommodation);

    this.logger.log(`Acomodación ${id} actualizada por usuario ${userId}`);

    return await this.loadAccommodation(id);
  }

  /**
   * Eliminar una acomodación
   */
  async removeAccommodation(id: string, userId: string, isAdmin: boolean): Promise<void> {
    const accommodation = await this.findOneAccommodation(id, userId, isAdmin);

    await this.accommodationRepository.remove(accommodation);

    this.logger.log(`Acomodación ${id} eliminada`);
  }

  /**
   * Cambiar estado de una acomodación
   */
  async changeAccommodationStatus(
    id: string,
    newStatus: AccommodationStatus,
    userId: string,
    isAdmin: boolean,
    comments?: string,
  ): Promise<DuaAccommodation> {
    const accommodation = await this.findOneAccommodation(id, userId, isAdmin);

    accommodation.status = newStatus;
    // accommodation.statusComments = comments; // Campo no existe en BD
    // accommodation.lastModifiedById = userId; // Campo no existe en BD

    if (newStatus === AccommodationStatus.APPROVED) {
      accommodation.approvedById = userId;
      // accommodation.approvedDate = new Date(); // Campo no existe en BD
    }

    await this.accommodationRepository.save(accommodation);

    this.logger.log(`Acomodación ${id} cambió estado a ${newStatus} por usuario ${userId}`);

    return await this.loadAccommodation(id);
  }

  /**
   * Obtener acomodaciones por perfil DUA
   */
  async findAccommodationsByProfile(
    studentId: string,
    actorUserId: string,
    isAdmin: boolean,
  ): Promise<DuaAccommodation[]> {
    const query = this.accommodationRepository.createQueryBuilder('accommodation')
      .leftJoinAndSelect('accommodation.effectivenessRecords', 'effectivenessRecords')
      .where('accommodation.studentId = :studentId', { studentId });
    if (!isAdmin) {
      query
        .innerJoin('accommodation.requestedBy', 'profileRequestingTeacher')
        .andWhere('profileRequestingTeacher.userId = :actorUserId', { actorUserId });
    }
    return query.orderBy('accommodation.createdAt', 'DESC').getMany();
  }

  /**
   * Obtener estadísticas de acomodaciones
   */
  async getAccommodationStatistics(filters: any = {}): Promise<any> {
    const baseQuery = this.accommodationRepository.createQueryBuilder('accommodation');
    this.scopeAccommodationQuery(baseQuery, filters, 'statisticsOwner');

    // Total de acomodaciones
    const totalAccommodations = await baseQuery.getCount();

    // Acomodaciones por estado
    const statusQuery = this.accommodationRepository
      .createQueryBuilder('accommodation')
      .select('accommodation.status', 'status')
      .addSelect('COUNT(*)', 'count');
    this.scopeAccommodationQuery(statusQuery, filters, 'statisticsStatusOwner');
    const accommodationsByStatus = await statusQuery
      .groupBy('accommodation.status')
      .getRawMany();

    // Acomodaciones por tipo
    const typeQuery = this.accommodationRepository
      .createQueryBuilder('accommodation')
      .select('accommodation.type', 'type')
      .addSelect('COUNT(*)', 'count');
    this.scopeAccommodationQuery(typeQuery, filters, 'statisticsTypeOwner');
    const accommodationsByType = await typeQuery
      .groupBy('accommodation.type')
      .getRawMany();

    // Acomodaciones creadas en los últimos 30 días
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const recentAccommodations = await baseQuery
      .andWhere('accommodation.createdAt >= :thirtyDaysAgo', { thirtyDaysAgo })
      .getCount();

    return {
      totalAccommodations,
      recentAccommodations,
      accommodationsByStatus,
      accommodationsByType,
      lastUpdated: new Date(),
    };
  }

  /**
   * Crear evaluación de efectividad
   */
  async createEffectivenessEvaluation(
    accommodationId: string,
    evaluationData: any,
    evaluatedBy: string,
    isAdmin: boolean,
  ): Promise<AccommodationEffectiveness> {
    // Verificar que la acomodación existe
    await this.findOneAccommodation(accommodationId, evaluatedBy, isAdmin);

    // Crear la evaluación
    const evaluation = this.effectivenessRepository.create({
      ...evaluationData,
      accommodationId,
      evaluatedBy,
      evaluationDate: new Date(),
    });

    const savedEvaluation = await this.effectivenessRepository.save(evaluation) as unknown as AccommodationEffectiveness;

    this.logger.log(`Evaluación de efectividad creada para acomodación ${accommodationId}`);

    return savedEvaluation;
  }

  /**
   * Obtener evaluaciones de efectividad
   */
  async getEffectivenessEvaluations(
    accommodationId: string,
    actorUserId: string,
    isAdmin: boolean,
  ): Promise<AccommodationEffectiveness[]> {
    await this.findOneAccommodation(accommodationId, actorUserId, isAdmin);
    return await this.effectivenessRepository.find({
      where: { accommodationId },
      relations: [],
      order: { evaluationDate: 'DESC' },
    });
  }

  /**
   * Obtener promedio de efectividad
   */
  async getAverageEffectiveness(
    accommodationId: string,
    actorUserId: string,
    isAdmin: boolean,
  ): Promise<number> {
    await this.findOneAccommodation(accommodationId, actorUserId, isAdmin);
    const result = await this.effectivenessRepository
      .createQueryBuilder('effectiveness')
      .select('AVG(effectiveness.effectivenessRating)', 'average')
      .where('effectiveness.accommodationId = :accommodationId', { accommodationId })
      .getRawOne();

    return parseFloat(result.average) || 0;
  }

  /**
   * Crear registro de efectividad general
   */
  async createEffectivenessRecord(data: any, evaluatedBy: string, isAdmin: boolean): Promise<any> {
    await this.findOneAccommodation(data.accommodationId, evaluatedBy, isAdmin);

    // Crear el registro de efectividad
    const effectivenessRecord = this.effectivenessRepository.create({
      accommodationId: data.accommodationId,
      evaluationDate: data.evaluationDate || new Date(),
      effectivenessRating: data.effectivenessRating,
      teacherFeedback: data.teacherFeedback || data.observations,
      studentFeedback: data.studentFeedback,
      evidence: data.evidence,
      adjustmentsNeeded: data.adjustmentsNeeded || data.recommendations,
      evaluatedBy: evaluatedBy,
    });

    const savedRecord = await this.effectivenessRepository.save(effectivenessRecord);

    this.logger.log(`Registro de efectividad creado: ${savedRecord.id} por usuario ${evaluatedBy}`);

    // Devolver el registro con todas las relaciones
    return await this.effectivenessRepository.findOne({
      where: { id: savedRecord.id },
      relations: [
        'accommodation',
        'accommodation.student',
        'accommodation.student.user',
        'accommodation.student.user.profile',
        'evaluatedByUser',
        'evaluatedByUser.profile',
      ],
    });
  }

  private assertActorCanAccess(
    accommodation: DuaAccommodation,
    actorUserId: string,
    isAdmin: boolean,
  ): void {
    if (isAdmin) return;
    if (accommodation.requestedBy?.user?.id !== actorUserId) {
      throw new ForbiddenException('No tiene permisos para acceder a esta acomodación');
    }
  }

  private scopeAccommodationQuery(query: any, filters: any, ownerAlias: string): void {
    if (filters.requestedByUserId) {
      query
        .innerJoin('accommodation.requestedBy', ownerAlias)
        .andWhere(`${ownerAlias}.userId = :requestedByUserId`, {
          requestedByUserId: filters.requestedByUserId,
        });
    } else if (filters.requestedById) {
      query.andWhere('accommodation.requestedById = :requestedById', {
        requestedById: filters.requestedById,
      });
    }
  }

  /**
   * Obtener registros de efectividad con filtros
   */
  async getEffectivenessRecords(filters: any = {}): Promise<any> {
    const queryBuilder = this.effectivenessRepository
      .createQueryBuilder('effectiveness')
      .leftJoinAndSelect('effectiveness.accommodation', 'accommodation')
      .leftJoinAndSelect('accommodation.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('effectiveness.evaluatedByUser', 'evaluatedByUser')
      .leftJoinAndSelect('evaluatedByUser.profile', 'evaluatedByProfile');

    // Aplicar filtros
    if (filters.evaluatedBy) {
      queryBuilder.andWhere('effectiveness.evaluatedBy = :evaluatedBy', { 
        evaluatedBy: filters.evaluatedBy 
      });
    }
    if (filters.requestedByUserId) {
      queryBuilder
        .innerJoin('accommodation.requestedBy', 'effectivenessOwner')
        .andWhere('effectivenessOwner.userId = :requestedByUserId', {
          requestedByUserId: filters.requestedByUserId,
        });
    }

    // Aplicar filtros de fecha
    if (filters.startDate) {
      queryBuilder.andWhere('effectiveness.evaluationDate >= :startDate', { 
        startDate: filters.startDate 
      });
    }
    if (filters.endDate) {
      queryBuilder.andWhere('effectiveness.evaluationDate <= :endDate', { 
        endDate: filters.endDate 
      });
    }

    // Aplicar límite si se especifica
    if (filters.limit) {
      queryBuilder.take(filters.limit);
    }

    queryBuilder.orderBy('effectiveness.evaluationDate', 'DESC');

    const records = await queryBuilder.getMany();

    // Calcular estadísticas
    const totalRecords = records.length;
    const averageRating = records.length > 0 
      ? records.reduce((sum, record) => sum + record.effectivenessRating, 0) / records.length 
      : 0;

    const ratingDistribution = records.reduce((acc, record) => {
      const rating = record.effectivenessRating;
      acc[rating] = (acc[rating] || 0) + 1;
      return acc;
    }, {} as any);

    return {
      data: records,
      total: totalRecords,
      page: 1,
      limit: filters.limit || records.length,
      statistics: {
        totalRecords,
        averageRating: Math.round(averageRating * 100) / 100,
        ratingDistribution,
      },
      lastUpdated: new Date(),
    };
  }

  /**
   * Obtener plantillas de acomodaciones
   */
  async getAccommodationTemplates(): Promise<any> {
    // Plantillas predefinidas de acomodaciones DUA
    const templates = [
      {
        id: 'visual-support',
        name: 'Apoyo Visual',
        type: 'VISUAL',
        category: 'Representación',
        description: 'Proporcionar materiales visuales adicionales para facilitar la comprensión',
        recommendations: [
          'Usar organizadores gráficos',
          'Incluir imágenes y diagramas',
          'Proporcionar códigos de colores',
          'Usar mapas conceptuales',
        ],
        subjects: ['Todas'],
        educationalLevels: ['Infantil', 'Primaria', 'Secundaria'],
      },
      {
        id: 'extended-time',
        name: 'Tiempo Extendido',
        type: 'TEMPORAL',
        category: 'Acción y Expresión',
        description: 'Proporcionar tiempo adicional para completar tareas y evaluaciones',
        recommendations: [
          'Permitir 50% más de tiempo en exámenes',
          'Dividir tareas largas en partes',
          'Ofrecer pausas frecuentes',
          'Flexibilidad en fechas de entrega',
        ],
        subjects: ['Todas'],
        educationalLevels: ['Primaria', 'Secundaria'],
      },
      {
        id: 'alternative-assessment',
        name: 'Evaluación Alternativa',
        type: 'EVALUATIVA',
        category: 'Acción y Expresión',
        description: 'Métodos alternativos de evaluación adaptados a las necesidades del estudiante',
        recommendations: [
          'Evaluación oral en lugar de escrita',
          'Proyectos prácticos',
          'Evaluación por portafolio',
          'Demostraciones físicas o digitales',
        ],
        subjects: ['Todas'],
        educationalLevels: ['Primaria', 'Secundaria'],
      },
      {
        id: 'environmental-modification',
        name: 'Modificación del Entorno',
        type: 'AMBIENTAL',
        category: 'Compromiso',
        description: 'Adaptaciones del entorno físico para mejorar el aprendizaje',
        recommendations: [
          'Asiento cerca del profesor',
          'Reducir distractores visuales',
          'Espacio de trabajo organizado',
          'Iluminación adecuada',
        ],
        subjects: ['Todas'],
        educationalLevels: ['Infantil', 'Primaria', 'Secundaria'],
      },
      {
        id: 'technology-support',
        name: 'Apoyo Tecnológico',
        type: 'TECNOLOGICA',
        category: 'Representación',
        description: 'Uso de tecnología para facilitar el acceso al contenido',
        recommendations: [
          'Software de lectura de texto',
          'Calculadoras gráficas',
          'Aplicaciones de organización',
          'Herramientas de comunicación aumentativa',
        ],
        subjects: ['Matemáticas', 'Lengua', 'Ciencias'],
        educationalLevels: ['Primaria', 'Secundaria'],
      },
      {
        id: 'content-modification',
        name: 'Modificación de Contenido',
        type: 'CURRICULAR',
        category: 'Representación',
        description: 'Adaptaciones en la presentación y complejidad del contenido',
        recommendations: [
          'Simplificar vocabulario',
          'Reducir número de problemas',
          'Proporcionar ejemplos adicionales',
          'Usar material concreto',
        ],
        subjects: ['Todas'],
        educationalLevels: ['Infantil', 'Primaria', 'Secundaria'],
      },
    ];

    return {
      templates,
      categories: [
        'Representación',
        'Acción y Expresión',
        'Compromiso',
      ],
      types: [
        'VISUAL',
        'TEMPORAL',
        'EVALUATIVA',
        'AMBIENTAL',
        'TECNOLOGICA',
        'CURRICULAR',
      ],
      lastUpdated: new Date(),
    };
  }

  /**
   * Obtener analytics de acomodaciones
   */
  async getAccommodationAnalytics(filters: any = {}): Promise<any> {
    const queryBuilder = this.accommodationRepository.createQueryBuilder('accommodation');
    this.scopeAccommodationQuery(queryBuilder, filters, 'analyticsOwner');

    // Aplicar filtros de fecha
    if (filters.startDate) {
      queryBuilder.andWhere('accommodation.createdAt >= :startDate', { 
        startDate: filters.startDate 
      });
    }
    if (filters.endDate) {
      queryBuilder.andWhere('accommodation.createdAt <= :endDate', { 
        endDate: filters.endDate 
      });
    }

    queryBuilder.andWhere('accommodation.isActive = :isActive', { isActive: true });

    // Total de acomodaciones en el período
    const totalAccommodations = await queryBuilder.getCount();

    // Acomodaciones por mes - nuevo query builder
    const monthlyQueryBuilder = this.accommodationRepository.createQueryBuilder('accommodation');
    this.scopeAccommodationQuery(monthlyQueryBuilder, filters, 'analyticsMonthOwner');
    if (filters.startDate) {
      monthlyQueryBuilder.andWhere('accommodation.createdAt >= :startDate', { startDate: filters.startDate });
    }
    if (filters.endDate) {
      monthlyQueryBuilder.andWhere('accommodation.createdAt <= :endDate', { endDate: filters.endDate });
    }
    monthlyQueryBuilder.andWhere('accommodation.isActive = :isActive', { isActive: true });

    const accommodationsByMonth = await monthlyQueryBuilder
      .select("DATE_TRUNC('month', accommodation.createdAt)", 'month')
      .addSelect('COUNT(*)', 'count')
      .groupBy("DATE_TRUNC('month', accommodation.createdAt)")
      .orderBy("DATE_TRUNC('month', accommodation.createdAt)", 'DESC')
      .getRawMany();

    // Acomodaciones por tipo - nuevo query builder
    const typeQueryBuilder = this.accommodationRepository.createQueryBuilder('accommodation');
    this.scopeAccommodationQuery(typeQueryBuilder, filters, 'analyticsTypeOwner');
    if (filters.startDate) {
      typeQueryBuilder.andWhere('accommodation.createdAt >= :startDate', { startDate: filters.startDate });
    }
    if (filters.endDate) {
      typeQueryBuilder.andWhere('accommodation.createdAt <= :endDate', { endDate: filters.endDate });
    }
    typeQueryBuilder.andWhere('accommodation.isActive = :isActive', { isActive: true });

    const accommodationsByType = await typeQueryBuilder
      .select('accommodation.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .groupBy('accommodation.type')
      .getRawMany();

    // Acomodaciones por estado - nuevo query builder
    const statusQueryBuilder = this.accommodationRepository.createQueryBuilder('accommodation');
    this.scopeAccommodationQuery(statusQueryBuilder, filters, 'analyticsStatusOwner');
    if (filters.startDate) {
      statusQueryBuilder.andWhere('accommodation.createdAt >= :startDate', { startDate: filters.startDate });
    }
    if (filters.endDate) {
      statusQueryBuilder.andWhere('accommodation.createdAt <= :endDate', { endDate: filters.endDate });
    }
    statusQueryBuilder.andWhere('accommodation.isActive = :isActive', { isActive: true });

    const accommodationsByStatus = await statusQueryBuilder
      .select('accommodation.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('accommodation.status')
      .getRawMany();

    // Tiempo promedio de aprobación - CAMPO NO EXISTE EN BD, devolvemos 0
    // const approvalTimeQuery = this.accommodationRepository
    //   .createQueryBuilder('accommodation')
    //   .select('AVG(EXTRACT(DAY FROM (accommodation.approvedDate - accommodation.createdAt)))', 'avgDays')
    //   .where('accommodation.status = :status', { status: 'APPROVED' })
    //   .andWhere('accommodation.approvedDate IS NOT NULL');

    // const avgApprovalTime = await approvalTimeQuery.getRawOne();
    const avgApprovalTime = { avgDays: null }; // Campo approvedDate no existe en BD

    // Efectividad promedio
    const effectivenessQuery = this.effectivenessRepository
      .createQueryBuilder('effectiveness')
      .leftJoin('effectiveness.accommodation', 'accommodation')
      .select('AVG(effectiveness.effectivenessRating)', 'average')
      .where('accommodation.isActive = :isActive', { isActive: true });

    if (filters.requestedByUserId) {
      effectivenessQuery
        .innerJoin('accommodation.requestedBy', 'analyticsEffectivenessOwner')
        .andWhere('analyticsEffectivenessOwner.userId = :requestedByUserId', {
          requestedByUserId: filters.requestedByUserId,
        });
    }

    if (filters.startDate) {
      effectivenessQuery.andWhere('effectiveness.evaluationDate >= :startDate', { 
        startDate: filters.startDate 
      });
    }
    if (filters.endDate) {
      effectivenessQuery.andWhere('effectiveness.evaluationDate <= :endDate', { 
        endDate: filters.endDate 
      });
    }

    const avgEffectiveness = await effectivenessQuery.getRawOne();

    // Top 5 tipos de acomodaciones más efectivos
    const topEffectiveTypes = await this.effectivenessRepository
      .createQueryBuilder('effectiveness')
      .leftJoin('effectiveness.accommodation', 'accommodation')
      .leftJoin('accommodation.requestedBy', 'analyticsTopOwner')
      .select('accommodation.type', 'type')
      .addSelect('AVG(effectiveness.effectivenessRating)', 'avgRating')
      .addSelect('COUNT(*)', 'evaluationCount')
      .where('accommodation.isActive = :isActive', { isActive: true })
      .andWhere(filters.requestedByUserId ? 'analyticsTopOwner.userId = :requestedByUserId' : '1=1', {
        requestedByUserId: filters.requestedByUserId,
      })
      .groupBy('accommodation.type')
      .having('COUNT(*) >= 3') // Al menos 3 evaluaciones
      .orderBy('AVG(effectiveness.effectivenessRating)', 'DESC')
      .limit(5)
      .getRawMany();

    const mostUsedTemplates = accommodationsByType
      .map((item) => ({ name: item.type, uses: Number(item.count) }))
      .sort((a, b) => b.uses - a.uses)
      .slice(0, 5);

    return {
      // Datos principales para el frontend
      totalAccommodations,
      activeAccommodations: Number(accommodationsByStatus.find(s => s.status === 'IMPLEMENTED')?.count || 0),
      averageEffectiveness: Math.round((parseFloat(avgEffectiveness.average) || 0) * 10) / 10,
      
      // Datos para gráficos del dashboard
      accommodationsByType: accommodationsByType.reduce((acc, item) => {
        acc[item.type] = parseInt(item.count);
        return acc;
      }, {} as Record<string, number>),
      
      // Plantillas más utilizadas para el dashboard
      mostUsedTemplates,
      
      overview: {
        totalAccommodations,
        avgApprovalTimeDays: Math.round(parseFloat(avgApprovalTime.avgDays) || 0),
        avgEffectivenessRating: Math.round((parseFloat(avgEffectiveness.average) || 0) * 100) / 100,
      },
      trends: {
        accommodationsByMonth: accommodationsByMonth.map(item => ({
          month: item.month,
          count: parseInt(item.count),
        })),
      },
      distributions: {
        byType: accommodationsByType.map(item => ({
          type: item.type,
          count: parseInt(item.count),
          percentage: Math.round((parseInt(item.count) / Math.max(1, totalAccommodations)) * 100),
        })),
        byStatus: accommodationsByStatus.map(item => ({
          status: item.status,
          count: parseInt(item.count),
          percentage: Math.round((parseInt(item.count) / Math.max(1, totalAccommodations)) * 100),
        })),
      },
      effectiveness: {
        topTypes: topEffectiveTypes.map(item => ({
          type: item.type,
          avgRating: Math.round(parseFloat(item.avgRating) * 100) / 100,
          evaluationCount: parseInt(item.evaluationCount),
        })),
      },
      periodStart: filters.startDate,
      periodEnd: filters.endDate,
      lastUpdated: new Date(),
    };
  }
}
