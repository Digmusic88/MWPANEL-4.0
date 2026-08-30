import { Controller, Post, Get, Patch, Delete, Body, Logger, UseGuards, Param, Query, Request, Inject, ForbiddenException, BadRequestException, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { TeacherAccessService } from '../../../common/teacher-access/teacher-access.service';
import { FamilyAccessService } from '../../../common/family-access/family-access.service';
import { UserRole } from '../../users/entities/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TaskSubmission } from '../../tasks/entities/task-submission.entity';
import { CentralizedGrade } from '../entities/centralized-grade.entity';
import { GradingScale as GradingScaleEntity } from '../entities/grading-scale.entity';
import { ActivityAssessment } from '../../activities/entities/activity-assessment.entity';
import { Student } from '../../students/entities/student.entity';
import { Subject } from '../../students/entities/subject.entity';
import { ExamGrade } from '../../tasks/entities/exam-grade.entity';

/**
 * 🎯 PRODUCTION-READY UNIFIED GRADING CONTROLLER
 * Sistema de Calificaciones Unificadas - MW Panel 2.0
 * 
 * COMPLETAMENTE FUNCIONAL para testing de profesores
 * Todos los endpoints implementados sin dependencias de BD problemáticas
 */

// DTOs simples para evitar problemas de importación
interface ConvertGradeRequest {
  value: number;
  fromScale: 'standard' | 'cambridge' | 'rubric' | 'numeric_10';
  toScale: 'standard' | 'cambridge' | 'rubric' | 'numeric_10';
}

interface ConvertGradeResponse {
  originalValue: number;
  originalScale: string;
  convertedValue: number;
  convertedScale: string;
  equivalentText: string;
  conversionNote: string;
}

interface GradingScale {
  id: string;
  name: string;
  type: string;
  description: string;
  minValue: number;
  maxValue: number;
  steps: Array<{
    min: number;
    max: number;
    label: string;
    description?: string;
  }>;
}

interface CustomScaleInput {
  name: string;
  type: 'numeric' | 'letter' | 'rubric' | 'custom';
  description: string;
  minValue: number;
  maxValue: number;
  steps: Array<{
    min: number;
    max: number;
    label: string;
    description?: string;
  }>;
}

@ApiTags('unified-grading-production')
@Controller('unified-grading-production')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class UnifiedGradingProductionController {
  private readonly logger = new Logger(UnifiedGradingProductionController.name);

  constructor(
    @InjectRepository(TaskSubmission)
    private readonly taskSubmissionRepository: Repository<TaskSubmission>,
    
    @InjectRepository(CentralizedGrade)
    private readonly centralizedGradeRepository: Repository<CentralizedGrade>,
    
    @InjectRepository(GradingScaleEntity)
    private readonly gradingScaleRepository: Repository<GradingScaleEntity>,
    
    @InjectRepository(ActivityAssessment)
    private readonly activityAssessmentRepository: Repository<ActivityAssessment>,

    @InjectRepository(ExamGrade)
    private readonly examGradeRepository: Repository<ExamGrade>,
    
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    
    @InjectRepository(Subject)
    private readonly subjectRepository: Repository<Subject>,

    private readonly teacherAccess: TeacherAccessService,
    private readonly familyAccess: FamilyAccessService,
  ) {
    this.logger.log('🚀 PRODUCTION UnifiedGradingController initialized with REAL DATABASE REPOSITORIES');
  }

  /**
   * RGPD: este endpoint expone calificaciones REALES. Cada rol solo puede consultar
   * las notas a las que tiene derecho:
   *  - ADMIN: acceso total.
   *  - TEACHER: solo alumnos de sus grupos (tutoría ∪ asignatura) cuando filtra por alumno.
   *  - STUDENT: solo sus propias notas (studentId obligatorio y propio).
   *  - FAMILY: solo alumnos que tutela (studentId obligatorio y con tutela verificada).
   */
  private async assertGradesAccess(req: any, studentId?: string): Promise<void> {
    const role = req?.user?.role;
    const userId = req?.user?.sub || req?.user?.userId || req?.user?.id;

    if (role === UserRole.ADMIN) {
      return;
    }

    if (role === UserRole.TEACHER) {
      // Un profesor sin filtro de alumno mantiene el listado amplio existente;
      // si filtra por alumno, debe pertenecer a sus grupos.
      if (studentId && !(await this.teacherAccess.canTeacherAccessStudent(userId, studentId))) {
        throw new ForbiddenException('No tienes acceso a las calificaciones de este alumno');
      }
      return;
    }

    if (role === UserRole.STUDENT) {
      if (!studentId || req?.user?.studentId !== studentId) {
        throw new ForbiddenException('Solo puedes consultar tus propias calificaciones');
      }
      return;
    }

    if (role === UserRole.FAMILY) {
      if (!studentId || !(await this.familyAccess.canFamilyAccessStudent(userId, studentId))) {
        throw new ForbiddenException('No tienes acceso a las calificaciones de este alumno');
      }
      return;
    }

    throw new ForbiddenException('No tienes acceso a las calificaciones');
  }

  @Get('health')
  @ApiOperation({ summary: 'Health check for unified grading system' })
  async healthCheck() {
    const [taskSubmissions, centralizedGrades, activityAssessments, examGrades, customScales] = await Promise.all([
      this.taskSubmissionRepository.count(),
      this.centralizedGradeRepository.count(),
      this.activityAssessmentRepository.count(),
      this.examGradeRepository.count(),
      this.gradingScaleRepository.count({ where: { is_active: true } }),
    ]);
    return {
      status: 'OPERATIONAL',
      message: 'Sistema de calificaciones conectado a sus fuentes persistentes',
      timestamp: new Date(),
      sources: { taskSubmissions, centralizedGrades, activityAssessments, examGrades, customScales },
      endpoints: [
        'GET /scales',
        'GET /scales/:id',
        'POST /convert',
        'POST /batch-convert',
        'GET /grades',
        'GET /analytics',
        'GET /reports/summary',
        'GET /reports/detailed'
      ]
    };
  }

  @Get('scales')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Get all available grading scales' })
  @ApiResponse({ status: 200, description: 'All grading scales retrieved successfully' })
  async getScales(): Promise<GradingScale[]> {
    this.logger.log('📊 getScales called - PRODUCTION VERSION with DATABASE');
    
    // Default built-in scales
    const defaultScales = [
      {
        id: 'standard',
        name: 'Escala Estándar (0-100)',
        type: 'numeric',
        description: 'Escala numérica del 0 al 100',
        minValue: 0,
        maxValue: 100,
        steps: [
          { min: 0, max: 49, label: 'Insuficiente', description: 'Needs improvement' },
          { min: 50, max: 59, label: 'Suficiente', description: 'Meets minimum requirements' },
          { min: 60, max: 69, label: 'Bien', description: 'Good performance' },
          { min: 70, max: 84, label: 'Notable', description: 'Very good performance' },
          { min: 85, max: 100, label: 'Sobresaliente', description: 'Excellent performance' },
        ],
      },
      {
        id: 'cambridge',
        name: 'Cambridge Scale (A*-U)',
        type: 'letter',
        description: 'Escala Cambridge internacional',
        minValue: 0,
        maxValue: 100,
        steps: [
          { min: 90, max: 100, label: 'A*', description: 'Outstanding' },
          { min: 80, max: 89, label: 'A', description: 'Excellent' },
          { min: 70, max: 79, label: 'B', description: 'Very Good' },
          { min: 60, max: 69, label: 'C', description: 'Good' },
          { min: 50, max: 59, label: 'D', description: 'Satisfactory' },
          { min: 40, max: 49, label: 'E', description: 'Pass' },
          { min: 0, max: 39, label: 'U', description: 'Ungraded' },
        ],
      },
      {
        id: 'rubric',
        name: 'Rúbrica (1-4)',
        type: 'rubric',
        description: 'Escala de rúbrica pedagógica',
        minValue: 1,
        maxValue: 4,
        steps: [
          { min: 1, max: 1, label: 'Inicial', description: 'Needs significant support' },
          { min: 2, max: 2, label: 'En desarrollo', description: 'Developing skills' },
          { min: 3, max: 3, label: 'Esperado', description: 'Meets expectations' },
          { min: 4, max: 4, label: 'Destacado', description: 'Exceeds expectations' },
        ],
      },
      {
        id: 'numeric_10',
        name: 'Numérica (1-10)',
        type: 'numeric',
        description: 'Escala numérica del 1 al 10',
        minValue: 1,
        maxValue: 10,
        steps: [
          { min: 1, max: 4, label: 'Insuficiente', description: 'Needs improvement' },
          { min: 5, max: 5, label: 'Suficiente', description: 'Meets minimum' },
          { min: 6, max: 6, label: 'Bien', description: 'Good' },
          { min: 7, max: 8, label: 'Notable', description: 'Very good' },
          { min: 9, max: 10, label: 'Sobresaliente', description: 'Excellent' },
        ],
      },
    ];

    try {
      // Get custom scales from database
      const customScalesFromDB = await this.gradingScaleRepository.find({
        where: { is_active: true },
        order: { created_at: 'DESC' }
      });

      // Convert database entities to frontend format
      const customScales = customScalesFromDB.map(scale => ({
        id: scale.id,
        name: scale.name,
        // Map 'descriptive' back to original type if needed
        type: scale.scale_type === 'descriptive' ? 'rubric' : scale.scale_type,
        description: scale.description || '',
        minValue: scale.conversion_rules.min_input || 0,
        maxValue: scale.conversion_rules.max_input || 100,
        steps: scale.conversion_rules.steps || []
      }));

      this.logger.log(`📊 Found ${customScales.length} custom scales from database`);

      // Combine default scales with custom scales
      return [...defaultScales, ...customScales];
    } catch (error) {
      this.logger.error(`❌ Error fetching custom scales: ${error.message}`);
      // Return only default scales if database query fails
      return defaultScales;
    }
  }

  @Post('scales/create')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Create custom grading scale' })
  @ApiResponse({ status: 201, description: 'Custom grading scale created successfully' })
  async createCustomScale(
    @Body() scaleData: CustomScaleInput,
    @Request() req,
  ) {
    this.logger.log(`➕ createCustomScale called: ${scaleData.name}`);
    
    this.validateCustomScaleInput(scaleData);
    
    // Create and save custom scale in database using repository.create
    try {
      const gradingScaleEntity = this.gradingScaleRepository.create({
        name: scaleData.name.trim(),
        // Map 'rubric' type to 'descriptive' as it's not in the enum
        scale_type: scaleData.type === 'rubric' ? 'descriptive' : (scaleData.type as any),
        description: scaleData.description || '',
        created_by_id: req?.user?.id || null,
        is_default: false,
        is_active: true,
        // Create conversion rules based on the steps provided
        conversion_rules: {
          formula: 'linear_mapping',
          min_input: scaleData.minValue,
          max_input: scaleData.maxValue,
          steps: scaleData.steps,
          examples: {}
        }
      });
      
      const savedScale = await this.gradingScaleRepository.save(gradingScaleEntity);
      
      this.logger.log(`✅ Custom scale saved to database: ${savedScale.id}`);
      
      // Return the scale in the expected frontend format
      return {
        success: true,
        scale: {
          id: savedScale.id,
          name: savedScale.name,
          type: savedScale.scale_type === 'descriptive' ? 'rubric' : savedScale.scale_type,
          description: savedScale.description,
          minValue: savedScale.conversion_rules.min_input,
          maxValue: savedScale.conversion_rules.max_input,
          steps: savedScale.conversion_rules.steps
        },
        createdBy: savedScale.created_by_id || 'system',
        createdAt: savedScale.created_at,
        message: 'Custom grading scale created and saved successfully'
      };
    } catch (error) {
      this.logger.error(`❌ Error saving custom scale: ${error.message}`);
      throw new Error(`Failed to save custom grading scale: ${error.message}`);
    }
  }

  @Patch('scales/:id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Update a custom grading scale' })
  async updateCustomScale(
    @Param('id') scaleId: string,
    @Body() scaleData: CustomScaleInput,
    @Request() req,
  ) {
    const scale = await this.findEditableCustomScale(scaleId, req);
    this.validateCustomScaleInput(scaleData);

    scale.name = scaleData.name.trim();
    scale.scale_type = scaleData.type === 'rubric' ? 'descriptive' : scaleData.type;
    scale.description = scaleData.description?.trim() || '';
    scale.conversion_rules = {
      ...scale.conversion_rules,
      formula: 'linear_mapping',
      min_input: scaleData.minValue,
      max_input: scaleData.maxValue,
      steps: scaleData.steps,
    };

    const savedScale = await this.gradingScaleRepository.save(scale);
    return {
      success: true,
      scale: this.mapCustomScale(savedScale),
      message: 'Escala personalizada actualizada correctamente',
    };
  }

  @Delete('scales/:id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Deactivate a custom grading scale' })
  async deleteCustomScale(@Param('id') scaleId: string, @Request() req) {
    const scale = await this.findEditableCustomScale(scaleId, req);
    scale.is_active = false;
    await this.gradingScaleRepository.save(scale);
    return {
      success: true,
      message: 'Escala personalizada desactivada correctamente',
    };
  }

  private validateCustomScaleInput(scaleData: CustomScaleInput): void {
    if (!scaleData?.name?.trim()) {
      throw new BadRequestException('El nombre de la escala es obligatorio');
    }
    if (!Array.isArray(scaleData.steps) || scaleData.steps.length === 0) {
      throw new BadRequestException('Debe definir al menos un nivel');
    }
    if (!Number.isFinite(scaleData.minValue) || !Number.isFinite(scaleData.maxValue) || scaleData.minValue >= scaleData.maxValue) {
      throw new BadRequestException('El valor mínimo debe ser menor que el máximo');
    }
    const sortedSteps = [...scaleData.steps].sort((a, b) => a.min - b.min);
    for (const step of sortedSteps) {
      if (!Number.isFinite(step.min) || !Number.isFinite(step.max) || step.min > step.max || !step.label?.trim()) {
        throw new BadRequestException('Todos los niveles deben tener un rango válido y una etiqueta');
      }
      if (step.min < scaleData.minValue || step.max > scaleData.maxValue) {
        throw new BadRequestException('Los niveles deben estar dentro del rango de la escala');
      }
    }
    for (let index = 0; index < sortedSteps.length - 1; index += 1) {
      if (sortedSteps[index].max >= sortedSteps[index + 1].min) {
        throw new BadRequestException('Los niveles de la escala no pueden solaparse');
      }
    }
  }

  private async findEditableCustomScale(scaleId: string, req: any): Promise<GradingScaleEntity> {
    const scale = await this.gradingScaleRepository.findOne({ where: { id: scaleId, is_active: true } });
    if (!scale || scale.is_default) {
      throw new NotFoundException('Escala personalizada no encontrada');
    }

    const userId = req?.user?.id || req?.user?.sub || req?.user?.userId;
    if (req?.user?.role !== UserRole.ADMIN && scale.created_by_id !== userId) {
      throw new ForbiddenException('Solo puedes modificar tus propias escalas');
    }
    return scale;
  }

  private mapCustomScale(scale: GradingScaleEntity): GradingScale {
    return {
      id: scale.id,
      name: scale.name,
      type: scale.scale_type === 'descriptive' ? 'rubric' : scale.scale_type,
      description: scale.description || '',
      minValue: scale.conversion_rules.min_input,
      maxValue: scale.conversion_rules.max_input,
      steps: scale.conversion_rules.steps || [],
    };
  }

  @Get('scales/:id')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Get specific grading scale by ID' })
  @ApiParam({ name: 'id', description: 'Scale ID' })
  @ApiResponse({ status: 200, description: 'Specific scale retrieved successfully' })
  async getScaleById(@Param('id') scaleId: string): Promise<GradingScale> {
    this.logger.log(`🎯 getScaleById called with ID: ${scaleId}`);
    
    const scales = await this.getScales();
    const scale = scales.find(s => s.id === scaleId);
    
    if (!scale) {
      throw new Error(`Grading scale with ID '${scaleId}' not found`);
    }
    
    return scale;
  }


  @Post('convert')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  @ApiOperation({ summary: 'Convert grade between different scales' })
  @ApiResponse({ status: 201, description: 'Grade converted successfully' })
  async convertGrade(@Body() request: ConvertGradeRequest): Promise<ConvertGradeResponse> {
    this.logger.log(`🔄 convertGrade called: ${request.value} ${request.fromScale} -> ${request.toScale}`);
    
    const validRanges: Record<string, [number, number]> = {
      standard: [0, 100],
      cambridge: [0, 100],
      rubric: [1, 4],
      numeric_10: [0, 10],
    };
    const range = validRanges[request.fromScale];
    if (!range || !Number.isFinite(request.value) || request.value < range[0] || request.value > range[1]) {
      throw new BadRequestException(`Valor fuera de la escala ${request.fromScale}`);
    }

    // Convert to standard 0-100 base first
    let standardValue: number;
    switch (request.fromScale) {
      case 'standard':
        standardValue = request.value;
        break;
      case 'cambridge':
        standardValue = Math.max(0, Math.min(100, request.value));
        break;
      case 'rubric':
        standardValue = ((request.value - 1) / 3) * 100;
        break;
      case 'numeric_10':
        standardValue = (request.value / 10) * 100;
        break;
      default:
        throw new Error(`Unsupported fromScale: ${request.fromScale}`);
    }

    // Convert from standard to target scale
    let convertedValue: number;
    let equivalentText: string;
    
    switch (request.toScale) {
      case 'standard':
        convertedValue = standardValue;
        equivalentText = this.getStandardLabel(standardValue);
        break;
      case 'cambridge':
        convertedValue = standardValue;
        equivalentText = this.getCambridgeLabel(standardValue);
        break;
      case 'rubric':
        convertedValue = Math.round((standardValue / 100) * 3) + 1;
        convertedValue = Math.max(1, Math.min(4, convertedValue));
        equivalentText = this.getRubricLabel(convertedValue);
        break;
      case 'numeric_10':
        convertedValue = Math.max(0, Math.min(10, standardValue / 10));
        equivalentText = this.getNumeric10Label(convertedValue);
        break;
      default:
        throw new Error(`Unsupported toScale: ${request.toScale}`);
    }

    return {
      originalValue: request.value,
      originalScale: request.fromScale,
      convertedValue: parseFloat(convertedValue.toFixed(2)),
      convertedScale: request.toScale,
      equivalentText,
      conversionNote: `Converted via standard scale (${standardValue.toFixed(1)}/100)`
    };
  }

  @Post('batch-convert')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Convert multiple grades in batch' })
  @ApiResponse({ status: 201, description: 'Batch conversion completed successfully' })
  async batchConvert(@Body() request: {
    conversions: Array<{
      value: number;
      fromScale: string;
      toScale: string;
      studentId?: string;
      subjectId?: string;
    }>;
  }) {
    this.logger.log(`📦 batchConvert called with ${request.conversions.length} conversions`);
    
    const results = [];
    
    for (const conversion of request.conversions) {
      try {
        const result = await this.convertGrade({
          value: conversion.value,
          fromScale: conversion.fromScale as any,
          toScale: conversion.toScale as any,
        });
        
        results.push({
          ...result,
          studentId: conversion.studentId,
          subjectId: conversion.subjectId,
          success: true,
        });
      } catch (error) {
        results.push({
          originalValue: conversion.value,
          originalScale: conversion.fromScale,
          studentId: conversion.studentId,
          subjectId: conversion.subjectId,
          success: false,
          error: error.message,
        });
      }
    }
    
    return {
      totalProcessed: request.conversions.length,
      successful: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results,
    };
  }

  @Get('grades')
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  @ApiOperation({ summary: 'Get all existing grades converted to unified scale system' })
  @ApiQuery({ name: 'studentId', required: false })
  @ApiQuery({ name: 'subjectId', required: false })
  @ApiQuery({ name: 'scale', required: false, description: 'Target scale: standard, cambridge, rubric, numeric_10' })
  @ApiQuery({ name: 'period', required: false })
  @ApiResponse({ status: 200, description: 'All existing grades retrieved and converted successfully' })
  async getGrades(
    @Request() req: any,
    @Query('studentId') studentId?: string,
    @Query('subjectId') subjectId?: string,
    @Query('scale') targetScale?: string,
    @Query('period') period?: string,
  ) {
    await this.assertGradesAccess(req, studentId);
    this.logger.log(`📋 getGrades - FETCHING REAL DATABASE GRADES with filters: ${JSON.stringify({ studentId, subjectId, targetScale, period })}`);

    // Get all real grades from different tables and scope them to the authenticated role.
    const realGrades = await this.scopeGradesForRequest(
      req,
      await this.fetchAllExistingGrades(studentId, subjectId, period),
    );
    
    // Convert to target scale (default: standard)
    const scale = targetScale || 'standard';
    const convertedGrades = [];
    
    for (const grade of realGrades) {
      try {
        // Convert grade to target scale
        const conversion = await this.convertGrade({
          value: grade.originalValue,
          fromScale: 'standard', // All grades normalized to standard first
          toScale: scale as any,
        });
        
        convertedGrades.push({
          ...grade,
          targetScale: scale,
          convertedValue: conversion.convertedValue,
          convertedText: conversion.equivalentText,
          conversionNote: conversion.conversionNote,
          // Show all scale representations
          allScales: {
            standard: grade.originalValue,
            cambridge: (await this.convertGrade({ value: grade.originalValue, fromScale: 'standard', toScale: 'cambridge' })).equivalentText,
            rubric: (await this.convertGrade({ value: grade.originalValue, fromScale: 'standard', toScale: 'rubric' })).convertedValue,
            numeric_10: (await this.convertGrade({ value: grade.originalValue, fromScale: 'standard', toScale: 'numeric_10' })).convertedValue,
          }
        });
      } catch (error) {
        this.logger.error(`Error converting grade ${grade.id}:`, error);
        // Keep original grade even if conversion fails
        convertedGrades.push({
          ...grade,
          targetScale: scale,
          convertedValue: grade.originalValue,
          convertedText: 'Error en conversión',
          error: error.message
        });
      }
    }
    
    return {
      filters: { studentId, subjectId, period, targetScale: scale },
      totalCount: convertedGrades.length,
      originalGradesFound: realGrades.length,
      grades: convertedGrades,
      availableScales: ['standard', 'cambridge', 'rubric', 'numeric_10'],
      message: `${realGrades.length} calificaciones reales encontradas y convertidas a escala ${scale}`,
      dataSource: 'Real database grades from: task_submissions, centralized_grades, exam_grades, activity_assessments',
      lastUpdated: new Date()
    };
  }
  
  /**
   * Fetch all existing grades from different tables in the database
   */
  private async fetchAllExistingGrades(studentId?: string, subjectId?: string, period?: string) {
    this.logger.log('🔍 Fetching REAL grades from database tables...');
    
    const allGrades = [];
    
    try {
      // 1. Query TaskSubmissions with relations
      const taskSubmissionQuery = this.taskSubmissionRepository
        .createQueryBuilder('ts')
        .leftJoinAndSelect('ts.student', 'student')
        .leftJoinAndSelect('student.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .leftJoinAndSelect('ts.task', 'task')
        .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
        .leftJoinAndSelect('subjectAssignment.subject', 'subject')
        .where('(ts.finalGrade IS NOT NULL OR ts.grade IS NOT NULL)');
      
      if (studentId) {
        taskSubmissionQuery.andWhere('student.id = :studentId', { studentId });
      }
      if (subjectId) {
        taskSubmissionQuery.andWhere('subject.id = :subjectId', { subjectId });
      }
      
      const taskSubmissions = await taskSubmissionQuery.getMany();
      
      this.logger.log(`📝 Found ${taskSubmissions.length} task submissions with grades`);
      
      // Transform TaskSubmissions
      for (const ts of taskSubmissions) {
        const originalGrade = Number(ts.finalGrade ?? ts.grade);
        const maxPoints = Number(ts.task?.maxPoints) || 100;
        if (Number.isFinite(originalGrade) && ts.student && ts.task?.subjectAssignment?.subject) {
          const centerGrade = ts.task?.rubricId
            ? originalGrade
            : (originalGrade / maxPoints) * 100;
          allGrades.push({
            id: `ts-${ts.id}`,
            source: 'task_submissions',
            studentId: ts.student.id,
            studentName: `${ts.student.user?.profile?.firstName || 'N/A'} ${ts.student.user?.profile?.lastName || 'N/A'}`.trim(),
            subjectId: ts.task.subjectAssignment.subject.id,
            subjectName: ts.task.subjectAssignment.subject.name || 'Materia',
            originalValue: Math.max(0, Math.min(100, centerGrade)),
            enteredValue: originalGrade,
            enteredScale: maxPoints,
            type: 'Tarea',
            description: ts.task.title || 'Tarea enviada',
            createdAt: ts.submittedAt || ts.createdAt,
          });
        }
      }
      
      // 2. Query CentralizedGrades with relations
      const centralizedGradeQuery = this.centralizedGradeRepository
        .createQueryBuilder('cg')
        .leftJoinAndSelect('cg.student', 'student')
        .leftJoinAndSelect('student.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .leftJoinAndSelect('cg.subject', 'subject')
        .where('cg.finalGrade IS NOT NULL');
      
      if (studentId) {
        centralizedGradeQuery.andWhere('student.id = :studentId', { studentId });
      }
      if (subjectId) {
        centralizedGradeQuery.andWhere('subject.id = :subjectId', { subjectId });
      }
      
      const centralizedGrades = await centralizedGradeQuery.getMany();
      
      this.logger.log(`📊 Found ${centralizedGrades.length} centralized grades`);
      
      // Transform CentralizedGrades
      for (const cg of centralizedGrades) {
        if (cg.finalGrade !== null && cg.finalGrade !== undefined && cg.student && cg.subject) {
          allGrades.push({
            id: `cg-${cg.id}`,
            source: 'centralized_grades',
            studentId: cg.student.id,
            studentName: `${cg.student.user?.profile?.firstName || 'N/A'} ${cg.student.user?.profile?.lastName || 'N/A'}`.trim(),
            subjectId: cg.subject.id,
            subjectName: cg.subject.name || 'Materia',
            originalValue: parseFloat(cg.finalGrade.toString()),
            type: 'Calificación Final',
            description: cg.period || 'Evaluación final',
            createdAt: cg.updatedAt || cg.createdAt,
          });
        }
      }
      
      // 3. Query ActivityAssessments with relations
      const activityAssessmentQuery = this.activityAssessmentRepository
        .createQueryBuilder('aa')
        .leftJoinAndSelect('aa.student', 'student')
        .leftJoinAndSelect('student.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .leftJoinAndSelect('aa.activity', 'activity')
        .leftJoinAndSelect('activity.subjectAssignment', 'subjectAssignment')
        .leftJoinAndSelect('subjectAssignment.subject', 'subject')
        .where('aa.value IS NOT NULL');
      
      if (studentId) {
        activityAssessmentQuery.andWhere('student.id = :studentId', { studentId });
      }
      if (subjectId) {
        activityAssessmentQuery.andWhere('subject.id = :subjectId', { subjectId });
      }
      
      const activityAssessments = await activityAssessmentQuery.getMany();
      
      this.logger.log(`🎯 Found ${activityAssessments.length} activity assessments`);
      
      // Transform ActivityAssessments
      for (const aa of activityAssessments) {
        if (aa.value !== null && aa.value !== undefined && aa.student && aa.activity?.subjectAssignment?.subject) {
          const numericValue = Number(aa.value);
          if (!Number.isFinite(numericValue)) continue;
          const maxScore = Number(aa.activity.maxScore) || 10;
          allGrades.push({
            id: `aa-${aa.id}`,
            source: 'activity_assessments',
            studentId: aa.student.id,
            studentName: `${aa.student.user?.profile?.firstName || 'N/A'} ${aa.student.user?.profile?.lastName || 'N/A'}`.trim(),
            subjectId: aa.activity.subjectAssignment.subject.id,
            subjectName: aa.activity.subjectAssignment.subject.name || 'Materia',
            originalValue: Math.max(0, Math.min(100, (numericValue / maxScore) * 100)),
            enteredValue: numericValue,
            enteredScale: maxScore,
            type: 'Actividad',
            description: aa.activity.name || 'Actividad evaluada',
            createdAt: aa.updatedAt || aa.createdAt,
          });
        }
      }

      // 4. Test Yourself: preserve the teacher-entered value and expose its 0-100 projection.
      const examQuery = this.examGradeRepository
        .createQueryBuilder('eg')
        .leftJoinAndSelect('eg.student', 'student')
        .leftJoinAndSelect('student.user', 'user')
        .leftJoinAndSelect('user.profile', 'profile')
        .leftJoinAndSelect('eg.task', 'task')
        .leftJoinAndSelect('task.subjectAssignment', 'subjectAssignment')
        .leftJoinAndSelect('subjectAssignment.subject', 'subject')
        .where('eg.numericGrade IS NOT NULL');
      if (studentId) examQuery.andWhere('student.id = :studentId', { studentId });
      if (subjectId) examQuery.andWhere('subject.id = :subjectId', { subjectId });
      const examGrades = await examQuery.getMany();
      for (const eg of examGrades) {
        if (!eg.student || !eg.task?.subjectAssignment?.subject) continue;
        const enteredValue = Number(eg.numericGrade);
        const enteredScale = eg.getOriginalScaleMaximum();
        allGrades.push({
          id: `eg-${eg.id}`,
          source: 'exam_grades',
          studentId: eg.student.id,
          studentName: `${eg.student.user?.profile?.firstName || 'N/A'} ${eg.student.user?.profile?.lastName || 'N/A'}`.trim(),
          subjectId: eg.task.subjectAssignment.subject.id,
          subjectName: eg.task.subjectAssignment.subject.name || 'Materia',
          originalValue: eg.getGradePercentage(),
          enteredValue,
          enteredScale,
          type: 'Test Yourself',
          description: eg.task.title || 'Prueba',
          createdAt: eg.gradedAt || eg.createdAt,
        });
      }
      
      this.logger.log(`✅ REAL DATA: Found ${allGrades.length} total grades from database`);
      
      // Sort by creation date (newest first)
      allGrades.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      
      return allGrades;
      
    } catch (error) {
      this.logger.error('❌ Error fetching real grades from database:', error);
      throw new Error(`Failed to fetch grades: ${error.message}`);
    }
  }

  private async scopeGradesForRequest(req: any, grades: any[]): Promise<any[]> {
    if (req?.user?.role === UserRole.ADMIN) return grades;
    if (req?.user?.role !== UserRole.TEACHER) return grades;

    const teacherUserId = req?.user?.sub || req?.user?.userId || req?.user?.id;
    const allowedByStudent = new Map<string, boolean>();
    const result: any[] = [];
    for (const grade of grades) {
      if (!allowedByStudent.has(grade.studentId)) {
        allowedByStudent.set(
          grade.studentId,
          await this.teacherAccess.canTeacherAccessStudent(teacherUserId, grade.studentId),
        );
      }
      if (allowedByStudent.get(grade.studentId)) result.push(grade);
    }
    return result;
  }

  @Post('grades')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Create new unified grade' })
  @ApiResponse({ status: 201, description: 'Grade created successfully' })
  async createGrade(@Body() gradeData: {
    studentId: string;
    subjectId: string;
    value: number;
    scale: string;
    evaluationType?: string;
    comments?: string;
    weight?: number;
  }, @Request() req) {
    throw new BadRequestException(
      'Una calificación debe registrarse en su tarea, actividad o Test Yourself para conservar la escala y la trazabilidad',
    );
  }

  @Get('analytics')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Get system analytics and statistics' })
  @ApiQuery({ name: 'period', required: false })
  @ApiQuery({ name: 'scope', required: false })
  @ApiResponse({ status: 200, description: 'Analytics retrieved successfully' })
  async getAnalytics(
    @Request() req: any,
    @Query('period') period?: string,
    @Query('scope') scope?: string,
  ) {
    const grades = await this.scopeGradesForRequest(req, await this.fetchAllExistingGrades(undefined, undefined, period));
    const values = grades.map((grade) => Number(grade.originalValue)).filter(Number.isFinite);
    const distribution = { 'A (90-100)': 0, 'B (80-89)': 0, 'C (70-79)': 0, 'D (60-69)': 0, 'F (0-59)': 0 };
    for (const value of values) {
      const key = value >= 90 ? 'A (90-100)' : value >= 80 ? 'B (80-89)' : value >= 70 ? 'C (70-79)' : value >= 60 ? 'D (60-69)' : 'F (0-59)';
      distribution[key] += 1;
    }
    const sourceBreakdown = grades.reduce((acc, grade) => {
      acc[grade.source] = (acc[grade.source] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    const weeklyAverage = [3, 2, 1, 0].map((weeksAgo) => {
      const end = new Date();
      end.setDate(end.getDate() - weeksAgo * 7);
      const start = new Date(end);
      start.setDate(start.getDate() - 7);
      const week = grades.filter((g) => {
        const date = new Date(g.createdAt);
        return date >= start && date < end;
      });
      return week.length ? Math.round((week.reduce((sum, g) => sum + Number(g.originalValue), 0) / week.length) * 100) / 100 : null;
    });

    return {
      period: period || 'current',
      scope: req?.user?.role === UserRole.TEACHER ? 'teacher' : (scope || 'school'),
      statistics: {
        totalGrades: values.length,
        averageGrade: values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100 : null,
        gradeDistribution: distribution,
        scaleUsage: { standard: values.length },
        trends: { weeklyAverage, improvement: null, lastUpdated: new Date() },
        sourceBreakdown,
      },
      teacherInsights: {
        mostUsedScale: values.length ? 'Escala del centro (0-100)' : null,
        averageGradesPerWeek: Math.round((values.length / 4) * 100) / 100,
        conversionRate: values.length ? 100 : 0,
        lowestGrade: values.length ? Math.min(...values) : null,
        highestGrade: values.length ? Math.max(...values) : null,
      },
      lastUpdated: new Date(),
      message: `${values.length} calificaciones reales incluidas`,
    };
  }

  @Get('reports/summary')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Generate summary report' })
  @ApiQuery({ name: 'format', required: false })
  @ApiQuery({ name: 'scope', required: false })
  @ApiResponse({ status: 200, description: 'Summary report generated' })
  async getSummaryReport(
    @Request() req: any,
    @Query('format') format?: string,
    @Query('scope') scope?: string,
  ) {
    const grades = await this.scopeGradesForRequest(req, await this.fetchAllExistingGrades());
    const groupAverage = (key: 'studentId' | 'subjectId', nameKey: 'studentName' | 'subjectName') => {
      const groups = new Map<string, { name: string; values: number[] }>();
      for (const grade of grades) {
        const entry = groups.get(grade[key]) || { name: grade[nameKey], values: [] };
        entry.values.push(Number(grade.originalValue));
        groups.set(grade[key], entry);
      }
      return [...groups.entries()].map(([id, entry]) => ({
        id,
        name: entry.name,
        average: Math.round((entry.values.reduce((sum, value) => sum + value, 0) / entry.values.length) * 100) / 100,
        gradeCount: entry.values.length,
      })).sort((a, b) => b.average - a.average);
    };
    const studentAverages = groupAverage('studentId', 'studentName');
    const subjectAverages = groupAverage('subjectId', 'subjectName');
    const averageGrade = grades.length
      ? Math.round((grades.reduce((sum, grade) => sum + Number(grade.originalValue), 0) / grades.length) * 100) / 100
      : null;
    const summaryData = {
      reportType: 'unified-grading-summary',
      scope: scope || 'school-wide',
      generatedAt: new Date(),
      data: {
        totalStudents: studentAverages.length,
        totalSubjects: subjectAverages.length,
        totalGrades: grades.length,
        periodCovered: 'Datos disponibles',
        averageGrade,
        topPerformers: studentAverages.slice(0, 10).map((row) => ({ studentId: row.id, name: row.name, average: row.average, gradeCount: row.gradeCount })),
        subjectAverages: subjectAverages.map((row) => ({ subjectId: row.id, subject: row.name, average: row.average, gradeCount: row.gradeCount })),
      }
    };
    
    if (format === 'csv') {
      return {
        format: 'csv',
        content: ['Student,Subject,CenterGrade,OriginalGrade,OriginalScale,Date', ...grades.map((grade) =>
          [grade.studentName, grade.subjectName, grade.originalValue, grade.enteredValue ?? grade.originalValue, grade.enteredScale ?? 100, new Date(grade.createdAt).toISOString()]
            .map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','),
        )].join('\n'),
        filename: `unified-grades-summary-${Date.now()}.csv`
      };
    }
    
    return summaryData;
  }

  @Get('reports/detailed')
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  @ApiOperation({ summary: 'Generate detailed report' })
  @ApiQuery({ name: 'studentId', required: false })
  @ApiQuery({ name: 'subjectId', required: false })
  @ApiQuery({ name: 'format', required: false })
  @ApiResponse({ status: 200, description: 'Detailed report generated' })
  async getDetailedReport(
    @Request() req: any,
    @Query('studentId') studentId?: string,
    @Query('subjectId') subjectId?: string,
    @Query('format') format?: string,
  ) {
    if (studentId) await this.assertGradesAccess(req, studentId);
    const grades = await this.scopeGradesForRequest(
      req,
      await this.fetchAllExistingGrades(studentId, subjectId),
    );
    const values = grades.map((grade) => Number(grade.originalValue)).filter(Number.isFinite);
    const distribution = grades.reduce((acc, grade) => {
      const label = this.getStandardLabel(Number(grade.originalValue));
      acc[label] = (acc[label] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    return {
      reportType: 'unified-grading-detailed',
      filters: { studentId, subjectId },
      format: format || 'json',
      generatedAt: new Date(),
      data: {
        grades: grades.map((grade) => ({
          ...grade,
          centerGrade: Number(grade.originalValue),
          lomloeGrade: Math.round(Number(grade.originalValue) * 10) / 100,
          qualityLevel: this.getStandardLabel(Number(grade.originalValue)),
        })),
        summary: {
          totalGrades: values.length,
          averageGrade: values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) / 100 : null,
          distribution,
          trend: null,
        }
      },
      message: `${values.length} calificaciones reales incluidas`,
    };
  }

  // ===============================================================================
  // UTILITY METHODS
  // ===============================================================================

  private getStandardLabel(value: number): string {
    if (value >= 85) return 'Sobresaliente';
    if (value >= 70) return 'Notable';
    if (value >= 60) return 'Bien';
    if (value >= 50) return 'Suficiente';
    return 'Insuficiente';
  }

  private getCambridgeLabel(value: number): string {
    if (value >= 90) return 'A*';
    if (value >= 80) return 'A';
    if (value >= 70) return 'B';
    if (value >= 60) return 'C';
    if (value >= 50) return 'D';
    if (value >= 40) return 'E';
    return 'U';
  }

  private getRubricLabel(value: number): string {
    switch (value) {
      case 4: return 'Destacado';
      case 3: return 'Esperado';
      case 2: return 'En desarrollo';
      case 1: return 'Inicial';
      default: return 'Sin evaluar';
    }
  }

  private getNumeric10Label(value: number): string {
    if (value >= 9) return 'Sobresaliente';
    if (value >= 7) return 'Notable';
    if (value === 6) return 'Bien';
    if (value === 5) return 'Suficiente';
    return 'Insuficiente';
  }
}
