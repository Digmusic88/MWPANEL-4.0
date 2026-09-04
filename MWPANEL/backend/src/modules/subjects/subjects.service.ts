/**
 * @archivo: subjects.service.ts
 * @módulo: Subjects (Servicio de Asignaturas y Asignaciones)
 * @función: Gestión completa de asignaturas del curriculum y asignaciones profesor-grupo
 * @crítico: SÍ - Base del sistema académico con competencias españolas
 * @dependencias: Subject, SubjectAssignment, Teacher, ClassGroup, Course entities
 * @no_modificar: Códigos de asignaturas sin verificar sistema de evaluaciones
 * @relacionado_con: subjects.controller.ts, evaluations.service.ts, competencies.service.ts
 */

/**
 * SERVICIO: SubjectsService
 * UBICACIÓN: /backend/src/modules/subjects/subjects.service.ts
 * FUNCIÓN: Core del sistema académico - asignaturas y asignaciones profesor-grupo-materia
 * NO USAR PARA: Tareas individuales (usar tasks.service.ts) o actividades diarias (activities.service.ts)
 * MÉTODOS CRÍTICOS:
 *   - createSubject(): Crear asignaturas con códigos únicos y estructura Google Drive
 *   - createAssignment(): Asignar profesor a asignatura+grupo con validaciones
 *   - findSubjectsByStudent(): Obtener asignaturas de un estudiante específico
 *   - findSubjectsByTeacher(): Asignaturas que enseña un profesor
 *   - canTeacherEvaluateSubject(): Verificar permisos de evaluación competencial
 *
 * ENTIDADES GESTIONADAS:
 * - Subject: Asignaturas del curriculum (Matemáticas, Lengua, etc.)
 * - SubjectAssignment: Relación Profesor-Asignatura-Grupo-AñoAcadémico
 * - Course: Cursos académicos (1º Primaria, 2º ESO, etc.)
 * - ClassGroup: Grupos de clase (1º A, 2º B, etc.)
 * - Teacher: Profesores del sistema
 *
 * SISTEMA DE ASIGNACIONES:
 * Una SubjectAssignment conecta:
 * - UN profesor específico
 * - UNA asignatura del curriculum
 * - UN grupo de clase
 * - UN año académico
 * Esto permite que un profesor enseñe múltiples asignaturas/grupos
 * y que una asignatura sea enseñada por múltiples profesores
 *
 * VALIDACIONES IMPLEMENTADAS:
 * - Códigos únicos de asignaturas (no duplicados)
 * - Asignaciones únicas por combinación profesor-asignatura-grupo-año
 * - Verificación de existencia de entidades relacionadas
 * - Prevención de eliminación con asignaciones activas
 * - Permisos de evaluación basados en asignaciones
 *
 * INTEGRACIÓN CON EVALUACIONES:
 * - findSubjectsByStudent(): Para competency-evaluations
 * - canTeacherEvaluateSubject(): Control de permisos por asignación
 * - findAssignmentDetails(): Datos completos para evaluaciones
 * - Soporte completo para sistema competencial español
 *
 * INTEGRACIÓN CON GOOGLE DRIVE:
 * - createSubjectFolders(): Estructura automática por asignatura/nivel
 * - deleteSubjectFolders(): Limpieza controlada con verificación de contenido
 * - checkSubjectFolderContents(): Verificación antes de eliminaciones
 * - Actualmente DESHABILITADO (dependencias comentadas)
 *
 * ESTADÍSTICAS DISPONIBLES:
 * - Total de asignaturas y asignaciones
 * - Asignaturas sin asignaciones (orphaned)
 * - Profesores con asignaciones activas
 * - Ratio asignaciones por asignatura
 *
 * FILTROS Y CONSULTAS:
 * - Por curso académico (Course)
 * - Por profesor (Teacher assignments)
 * - Por grupo de clase (ClassGroup)
 * - Por año académico (AcademicYear)
 * - Por estudiante (vía ClassGroup membership)
 *
 * ESTADO ACTUAL: ✅ SISTEMA COMPLETO Y FUNCIONAL
 * - Todas las funcionalidades principales implementadas
 * - Sistema de asignaciones operativo y probado
 * - Integración con evaluaciones competenciales funcionando
 * - Google Drive folders temporalmente deshabilitado
 * - Soporte completo para curriculum español multi-nivel
 */

import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  GoneException,
  NotImplementedException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { Subject } from '../students/entities/subject.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { StudentSubjectAssignment } from '../students/entities/student-subject-assignment.entity';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { Course } from '../students/entities/course.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { CreateSubjectDto } from './dto/create-subject.dto';
import { UpdateSubjectDto } from './dto/update-subject.dto';
import { CreateSubjectAssignmentDto } from './dto/create-subject-assignment.dto';
import { CreateMultipleAssignmentDto } from './dto/create-multiple-assignment.dto';
import { UpdateSubjectAssignmentDto } from './dto/update-subject-assignment.dto';
import {
  CreateSubjectGroupDto,
  UpdateSubjectGroupDto,
  SetGroupStudentsDto,
} from './dto/subject-group.dto';
import { GradebookStructureBackfillService } from '../gradebook-structure/services/gradebook-structure-backfill.service';
import { SchedulesService } from '../schedules/schedules.service';
import { todayAtSchool } from '../academic-organization/academic-date.util';
import { NotificationsGateway } from '../communications/gateways/notifications.gateway';
// import { GoogleDriveService } from '../educational-resources/services/google-drive.service';
// import { FolderOrganizationService } from '../educational-resources/services/folder-organization.service';

@Injectable()
export class SubjectsService {
  private readonly logger = new Logger(SubjectsService.name);

  constructor(
    @InjectRepository(Subject)
    private readonly subjectRepository: Repository<Subject>,
    @InjectRepository(SubjectAssignment)
    private readonly assignmentRepository: Repository<SubjectAssignment>,
    @InjectRepository(StudentSubjectAssignment)
    private readonly studentAssignmentRepository: Repository<StudentSubjectAssignment>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(Teacher)
    private readonly teacherRepository: Repository<Teacher>,
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(AcademicYear)
    private readonly academicYearRepository: Repository<AcademicYear>,
    private readonly gradebookStructureBackfillService: GradebookStructureBackfillService,
    private readonly schedulesService: SchedulesService,
    @Optional()
    private readonly notificationsGateway?: NotificationsGateway // private readonly googleDriveService: GoogleDriveService,
  ) // private readonly folderOrganizationService: FolderOrganizationService,
  {}

  private retiredAcademicWriter(canonicalRoute: string, message: string): void {
    throw new GoneException({
      statusCode: 410,
      code: 'LEGACY_ACADEMIC_WRITER_RETIRED',
      message,
      canonicalRoute,
    });
  }

  // ==================== SUBJECTS ====================

  async findAllSubjects(): Promise<Subject[]> {
    return this.subjectRepository.find({
      relations: ['course', 'course.cycle', 'course.cycle.educationalLevel'],
      order: {
        course: { order: 'ASC' },
        name: 'ASC',
      },
    });
  }

  async findOneSubject(id: string): Promise<Subject> {
    const subject = await this.subjectRepository.findOne({
      where: { id },
      relations: ['course', 'course.cycle', 'course.cycle.educationalLevel'],
    });

    if (!subject) {
      throw new NotFoundException(`Asignatura con ID ${id} no encontrada`);
    }

    return subject;
  }

  async createSubject(createSubjectDto: CreateSubjectDto): Promise<Subject> {
    const { courseId, ...subjectData } = createSubjectDto;

    // Verificar que el curso existe
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
      relations: ['cycle', 'cycle.educationalLevel'],
    });
    if (!course) {
      throw new NotFoundException(`Curso con ID ${courseId} no encontrado`);
    }

    // Verificar que no existe otra asignatura con el mismo código
    const existingSubject = await this.subjectRepository.findOne({
      where: { code: subjectData.code },
    });
    if (existingSubject) {
      throw new ConflictException(
        `Ya existe una asignatura con el código "${subjectData.code}"`
      );
    }

    // Crear la asignatura
    const subject = this.subjectRepository.create({
      ...subjectData,
      course,
    });

    const savedSubject = await this.subjectRepository.save(subject);

    return savedSubject;
  }

  async updateSubject(
    id: string,
    updateSubjectDto: UpdateSubjectDto
  ): Promise<Subject> {
    const subject = await this.findOneSubject(id);
    const { courseId, ...updateData } = updateSubjectDto;

    // Actualizar curso si se proporciona
    if (courseId) {
      const course = await this.courseRepository.findOne({
        where: { id: courseId },
        relations: ['cycle', 'cycle.educationalLevel'],
      });
      if (!course) {
        throw new NotFoundException(`Curso con ID ${courseId} no encontrado`);
      }
      subject.course = course;
    }

    // Verificar código único si se está actualizando
    if (updateData.code && updateData.code !== subject.code) {
      const existingSubject = await this.subjectRepository.findOne({
        where: { code: updateData.code },
      });
      if (existingSubject) {
        throw new ConflictException(
          `Ya existe una asignatura con el código "${updateData.code}"`
        );
      }
    }

    // Aplicar actualizaciones
    Object.assign(subject, updateData);

    const savedSubject = await this.subjectRepository.save(subject);
    await this.notifySubjectAppearanceChanged(savedSubject.id);
    return savedSubject;
  }

  /**
   * Refresh only the open academic views that can consume this subject. The
   * payload contains no personal data and a notification failure must never
   * roll back a catalogue update that has already been committed.
   */
  private async notifySubjectAppearanceChanged(
    subjectId: string
  ): Promise<void> {
    if (!this.notificationsGateway) return;
    try {
      const rows: Array<{ userId: string }> =
        await this.subjectRepository.manager.query(
          `WITH recipient_ids AS (
             SELECT teacher."userId" AS "userId"
               FROM subject_assignments assignment
               JOIN teachers teacher ON teacher.id = assignment."teacherId"
              WHERE assignment."subjectId" = $1
             UNION
             SELECT linked_teacher."userId"
               FROM subject_assignments assignment
               JOIN subject_group_teachers group_teacher
                 ON group_teacher."subjectAssignmentId" = assignment.id
               JOIN teachers linked_teacher ON linked_teacher.id = group_teacher."teacherId"
              WHERE assignment."subjectId" = $1
                AND group_teacher.status = 'active'
             UNION
             SELECT student."userId"
               FROM subject_assignments assignment
               JOIN subject_group_memberships membership
                 ON membership."subjectAssignmentId" = assignment.id
               JOIN students student ON student.id = membership."studentId"
              WHERE assignment."subjectId" = $1
                AND membership.status = 'active'
             UNION
             SELECT student."userId"
               FROM subject_assignments assignment
               JOIN subject_assignment_students legacy_membership
                 ON legacy_membership."subjectAssignmentId" = assignment.id
               JOIN students student ON student.id = legacy_membership."studentId"
              WHERE assignment."subjectId" = $1
           )
           SELECT DISTINCT active_user.id AS "userId"
             FROM recipient_ids recipient
             JOIN users active_user ON active_user.id = recipient."userId"
            WHERE active_user."isActive" = true`,
          [subjectId]
        );
      const userIds = rows.map(row => row.userId).filter(Boolean);
      if (!userIds.length) return;
      this.notificationsGateway.sendAcademicUpdate(userIds, {
        entityType: 'subject',
        entityId: subjectId,
        action: 'appearance_updated',
        correlationId: randomUUID(),
      });
    } catch (error) {
      this.logger.warn(
        `No se pudo emitir la actualización visual de la asignatura ${subjectId}: ${
          error instanceof Error ? error.name : 'UnknownError'
        }`
      );
    }
  }

  async removeSubject(
    id: string,
    deleteFromDrive: boolean = false
  ): Promise<void> {
    const subject = await this.findOneSubject(id);

    // Verificar si hay asignaciones activas
    const activeAssignments = await this.assignmentRepository.count({
      where: { subject: { id } },
    });

    if (activeAssignments > 0) {
      throw new BadRequestException(
        `No se puede eliminar la asignatura porque tiene ${activeAssignments} asignaciones activas`
      );
    }

    // Handle Google Drive folder deletion if requested
    if (deleteFromDrive) {
      throw new NotImplementedException(
        'La eliminación de carpetas de Google Drive no está disponible; no se ha eliminado la asignatura'
      );
    }

    await this.subjectRepository.remove(subject);
  }

  async findSubjectsByCourse(courseId: string): Promise<Subject[]> {
    return this.subjectRepository.find({
      where: { course: { id: courseId } },
      relations: ['course'],
      order: { name: 'ASC' },
    });
  }

  // ==================== SUBJECT ASSIGNMENTS ====================

  async findAllAssignments(
    academicYearId?: string
  ): Promise<SubjectAssignment[]> {
    return this.assignmentRepository.find({
      where: {
        academicYear: academicYearId
          ? { id: academicYearId }
          : { isCurrent: true, isArchived: false },
      },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'subject.course',
        'classGroup',
        'classGroup.courses',
        'classGroups', // Nueva relación ManyToMany
        'classGroups.courses',
        'academicYear',
      ],
      order: {
        academicYear: { startDate: 'DESC' },
        classGroup: { name: 'ASC' },
        subject: { name: 'ASC' },
      },
    });
  }

  async findOneAssignment(id: string): Promise<SubjectAssignment> {
    const assignment = await this.assignmentRepository.findOne({
      where: { id },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'subject.course',
        'classGroup',
        'classGroup.courses',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
        'classGroups', // Nueva relación ManyToMany
        'classGroups.courses',
        'classGroups.students',
        'classGroups.students.user',
        'classGroups.students.user.profile',
        'academicYear',
      ],
    });

    if (!assignment) {
      throw new NotFoundException(`Asignación con ID ${id} no encontrada`);
    }

    if (assignment.classGroup?.students) {
      assignment.classGroup.students = assignment.classGroup.students.filter(
        (student) => student.user?.isActive === true,
      );
    }
    if (assignment.classGroups) {
      assignment.classGroups = assignment.classGroups.map((group) => ({
        ...group,
        students: (group.students || []).filter((student) => student.user?.isActive === true),
      })) as typeof assignment.classGroups;
    }
    return assignment;
  }

  /**
   * Override aditivo: si la asignación tiene membresía explícita de alumnos, esa es la lista
   * honrada; si no, cae al grupo base (comportamiento histórico). El caller debe cargar las
   * relaciones 'students' y 'classGroup.students'.
   */
  private resolveAssignmentRoster(assignment: SubjectAssignment): Student[] {
    if (assignment.students && assignment.students.length > 0) {
      return assignment.students;
    }
    return assignment.classGroup?.students ?? [];
  }

  async getStudentsByAssignment(assignmentId: string) {
    const assignment = await this.assignmentRepository.findOne({
      where: { id: assignmentId },
      relations: [
        'students',
        'students.user',
        'students.user.profile',
        'classGroup',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
      ],
    });

    if (!assignment) {
      throw new NotFoundException(
        `Asignación con ID ${assignmentId} no encontrada`
      );
    }

    const roster = this.resolveAssignmentRoster(assignment);

    let effectiveRoster = roster;
    const hasExplicit = assignment.students && assignment.students.length > 0;
    if (!hasExplicit) {
      const placedRows = await this.assignmentRepository
        .createQueryBuilder('a')
        .innerJoin('a.students', 's')
        .where('a.subjectId = :subjectId', { subjectId: assignment.subjectId })
        .andWhere('a.academicYearId = :ay', { ay: assignment.academicYearId })
        .select('s.id', 'studentId')
        .getRawMany();
      const placedIds = new Set(placedRows.map((r: any) => r.studentId));
      effectiveRoster = roster.filter(s => !placedIds.has(s.id));
    }

    const activeStudents = effectiveRoster
      .filter(student => student.user?.isActive === true)
      .map(student => ({
        id: student.id,
        enrollmentNumber: student.enrollmentNumber,
        user: {
          id: student.user.id,
          email: student.user.email,
          profile: {
            firstName: student.user.profile?.firstName || '',
            lastName: student.user.profile?.lastName || '',
            avatarUrl: student.user.profile?.avatarUrl || null,
          },
        },
      }));

    return activeStudents;
  }

  /**
   * Obtener TODOS los estudiantes únicos de TODAS las asignaturas del profesor
   * Útil para selector de estudiantes cuando se quiere elegir entre todos los estudiantes
   */
  async getAllStudentsByTeacher(teacherId: string, academicYearId?: string) {
    // Obtener todas las asignaciones del profesor
    const assignments = await this.assignmentRepository.find({
      where: {
        teacherId,
        academicYear: academicYearId
          ? { id: academicYearId }
          : { isCurrent: true, isArchived: false },
      },
      relations: [
        'classGroup',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
      ],
    });

    if (!assignments || assignments.length === 0) {
      return [];
    }

    // Recopilar todos los estudiantes de todas las asignaciones
    const allStudentsMap = new Map();

    assignments.forEach(assignment => {
      assignment.classGroup.students
        .filter(student => student.user?.isActive === true)
        .forEach(student => {
          // Usar Map para evitar duplicados (mismo estudiante en múltiples grupos)
          if (!allStudentsMap.has(student.id)) {
            allStudentsMap.set(student.id, {
              id: student.id,
              enrollmentNumber: student.enrollmentNumber,
              user: {
                id: student.user.id,
                email: student.user.email,
                profile: {
                  firstName: student.user.profile?.firstName || '',
                  lastName: student.user.profile?.lastName || '',
                  avatarUrl: student.user.profile?.avatarUrl || null,
                },
              },
            });
          }
        });
    });

    const uniqueStudents = Array.from(allStudentsMap.values());

    return uniqueStudents;
  }

  async createAssignment(
    createAssignmentDto: CreateSubjectAssignmentDto
  ): Promise<SubjectAssignment> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La creación directa de asignaciones se ha retirado. Use Organización académica.'
    );
    const {
      teacherId,
      subjectId,
      classGroupId,
      classGroupIds,
      academicYearId,
      ...assignmentData
    } = createAssignmentDto;

    // Determinar los IDs de grupos a usar (nuevo formato o legacy)
    const groupIdsToUse =
      classGroupIds && classGroupIds.length > 0
        ? classGroupIds
        : classGroupId
        ? [classGroupId]
        : [];

    if (groupIdsToUse.length === 0) {
      throw new BadRequestException(
        'Debe proporcionar al menos un grupo de clase (classGroupId o classGroupIds)'
      );
    }

    // Verificar que el profesor existe
    const teacher = await this.teacherRepository.findOne({
      where: { id: teacherId },
      relations: ['user', 'user.profile'],
    });
    if (!teacher) {
      throw new NotFoundException(`Profesor con ID ${teacherId} no encontrado`);
    }

    // Verificar que la asignatura existe
    const subject = await this.subjectRepository.findOne({
      where: { id: subjectId },
      relations: ['course'],
    });
    if (!subject) {
      throw new NotFoundException(
        `Asignatura con ID ${subjectId} no encontrada`
      );
    }

    // Verificar que todos los grupos de clase existen
    const classGroups: ClassGroup[] = [];
    for (const groupId of groupIdsToUse) {
      const classGroup = await this.classGroupRepository.findOne({
        where: { id: groupId },
        relations: ['courses'],
      });
      if (!classGroup) {
        throw new NotFoundException(
          `Grupo de clase con ID ${groupId} no encontrado`
        );
      }
      classGroups.push(classGroup);
    }

    // Verificar que el año académico existe
    const academicYear = await this.academicYearRepository.findOne({
      where: { id: academicYearId },
    });
    if (!academicYear) {
      throw new NotFoundException(
        `Año académico con ID ${academicYearId} no encontrado`
      );
    }

    // Verificar que no existe ya una asignación para este profesor+asignatura+año (ignorando grupos)
    const existingAssignment = await this.assignmentRepository.findOne({
      where: {
        teacher: { id: teacherId },
        subject: { id: subjectId },
        academicYear: { id: academicYearId },
      },
    });
    if (existingAssignment) {
      throw new ConflictException(
        `Ya existe una asignación para este profesor y asignatura en el año académico especificado. Use la edición para agregar más grupos.`
      );
    }

    // Crear la asignación con múltiples grupos
    const assignment = this.assignmentRepository.create({
      ...assignmentData,
      teacher,
      subject,
      classGroup: classGroups[0], // Mantener el primer grupo como legacy
      classGroupId: classGroups[0].id, // Campo legacy
      classGroups: classGroups, // Nueva relación ManyToMany
      academicYear,
    });

    const savedAssignment = await this.assignmentRepository.save(assignment);

    try {
      await this.gradebookStructureBackfillService.ensureDefaultTabsForAssignment(
        savedAssignment.id
      );
    } catch (e) {
      // Fail-soft: un fallo al crear las pestañas del cuaderno nunca debe impedir
      // que la asignatura se cree; se puede reparar más tarde con el backfill manual.
      console.warn(
        `No se pudieron crear las pestañas del cuaderno para ${savedAssignment.id}:`,
        (e as any)?.message
      );
    }

    return savedAssignment;
  }

  // ==================== FLUJO PROFESOR (cuelga del año académico activo) ====================

  /** Resuelve el Teacher a partir del userId del token */
  private async getTeacherByUserId(userId: string): Promise<Teacher> {
    const teacher = await this.teacherRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user', 'user.profile'],
    });
    if (!teacher) {
      throw new NotFoundException(
        'No se ha encontrado el perfil de profesor del usuario actual'
      );
    }
    return teacher;
  }

  /** Año académico activo: por fecha (hoy entre inicio y fin); fallback al marcado como actual */
  async getActiveAcademicYear(): Promise<AcademicYear> {
    const now = new Date();
    let year = await this.academicYearRepository
      .createQueryBuilder('ay')
      .where('ay.startDate <= :now AND ay.endDate >= :now', { now })
      .orderBy('ay.startDate', 'DESC')
      .getOne();
    if (!year) {
      year = await this.academicYearRepository.findOne({
        where: { isCurrent: true, isArchived: false } as any,
      });
    }
    if (!year) {
      throw new BadRequestException(
        'No hay ningún año académico activo. Pide al administrador que cree y active el año académico actual.'
      );
    }
    return year;
  }

  /** El profesor crea una asignatura (catálogo) él mismo */
  async createSubjectAsTeacher(
    dto: CreateSubjectDto,
    userId: string
  ): Promise<Subject> {
    this.retiredAcademicWriter(
      '/teacher/groups',
      'El profesorado debe utilizar una asignación autorizada desde Mis grupos docentes.'
    );
    await this.getTeacherByUserId(userId); // valida que es profesor
    return this.createSubject(dto);
  }

  /**
   * El profesor se asigna a sí mismo una asignatura+grupo en el año académico activo.
   * teacherId se toma del token (no del body) y academicYearId del año activo:
   * un profesor nunca puede crear asignaciones para otro profesor.
   */
  async createAssignmentAsTeacher(
    userId: string,
    data: {
      subjectId: string;
      classGroupId?: string;
      classGroupIds?: string[];
      weeklyHours?: number;
      notes?: string;
    }
  ): Promise<SubjectAssignment> {
    this.retiredAcademicWriter(
      '/teacher/groups',
      'La autoasignación docente se ha retirado. Use Mis grupos docentes.'
    );
    const teacher = await this.getTeacherByUserId(userId);
    const academicYear = await this.getActiveAcademicYear();
    return this.createAssignment({
      teacherId: teacher.id,
      subjectId: data.subjectId,
      classGroupId: data.classGroupId,
      classGroupIds: data.classGroupIds,
      academicYearId: academicYear.id,
      weeklyHours: data.weeklyHours ?? 1,
      notes: data.notes,
    } as CreateSubjectAssignmentDto);
  }

  /**
   * Flujo unificado "crear y calificar": el profesor elige una asignatura existente
   * o crea una nueva al vuelo, y obtiene la asignación lista en el año académico activo.
   */
  async quickSetupForTeacher(
    userId: string,
    data: {
      subjectId?: string;
      newSubject?: CreateSubjectDto;
      classGroupId?: string;
      classGroupIds?: string[];
      weeklyHours?: number;
    }
  ): Promise<SubjectAssignment> {
    this.retiredAcademicWriter(
      '/teacher/groups',
      'La configuración rápida se ha retirado porque omitía la autorización docente.'
    );
    const teacher = await this.getTeacherByUserId(userId);
    const academicYear = await this.getActiveAcademicYear();

    let subjectId = data.subjectId;
    if (!subjectId) {
      if (!data.newSubject) {
        throw new BadRequestException(
          'Debes indicar una asignatura existente (subjectId) o los datos de una nueva (newSubject)'
        );
      }
      const created = await this.createSubject(data.newSubject);
      subjectId = created.id;
    }

    return this.createAssignment({
      teacherId: teacher.id,
      subjectId,
      classGroupId: data.classGroupId,
      classGroupIds: data.classGroupIds,
      academicYearId: academicYear.id,
      weeklyHours: data.weeklyHours ?? 1,
    } as CreateSubjectAssignmentDto);
  }

  async updateAssignment(
    id: string,
    updateAssignmentDto: UpdateSubjectAssignmentDto
  ): Promise<SubjectAssignment> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La edición directa de asignaciones se ha retirado. Use Organización académica.'
    );
    const assignment = await this.findOneAssignment(id);
    const {
      teacherId,
      subjectId,
      classGroupId,
      classGroupIds,
      academicYearId,
      ...updateData
    } = updateAssignmentDto;

    // Actualizar profesor si se proporciona
    if (teacherId) {
      const teacher = await this.teacherRepository.findOne({
        where: { id: teacherId },
        relations: ['user', 'user.profile'],
      });
      if (!teacher) {
        throw new NotFoundException(
          `Profesor con ID ${teacherId} no encontrado`
        );
      }
      assignment.teacher = teacher;
    }

    // Actualizar asignatura si se proporciona
    if (subjectId) {
      const subject = await this.subjectRepository.findOne({
        where: { id: subjectId },
        relations: ['course'],
      });
      if (!subject) {
        throw new NotFoundException(
          `Asignatura con ID ${subjectId} no encontrada`
        );
      }
      assignment.subject = subject;
    }

    // Actualizar grupos de clase si se proporcionan (nuevo formato ManyToMany)
    if (classGroupIds && classGroupIds.length > 0) {
      const classGroups: ClassGroup[] = [];
      for (const groupId of classGroupIds) {
        const classGroup = await this.classGroupRepository.findOne({
          where: { id: groupId },
          relations: ['courses'],
        });
        if (!classGroup) {
          throw new NotFoundException(
            `Grupo de clase con ID ${groupId} no encontrado`
          );
        }
        classGroups.push(classGroup);
      }
      assignment.classGroups = classGroups;
      // Actualizar también el campo legacy con el primer grupo
      assignment.classGroup = classGroups[0];
      assignment.classGroupId = classGroups[0].id;
    } else if (classGroupId) {
      // Formato legacy - actualizar un solo grupo
      const classGroup = await this.classGroupRepository.findOne({
        where: { id: classGroupId },
        relations: ['courses'],
      });
      if (!classGroup) {
        throw new NotFoundException(
          `Grupo de clase con ID ${classGroupId} no encontrado`
        );
      }
      assignment.classGroup = classGroup;
      assignment.classGroupId = classGroupId;
      // También actualizar la relación ManyToMany con este único grupo
      assignment.classGroups = [classGroup];
    }

    // Actualizar año académico si se proporciona
    if (academicYearId) {
      const academicYear = await this.academicYearRepository.findOne({
        where: { id: academicYearId },
      });
      if (!academicYear) {
        throw new NotFoundException(
          `Año académico con ID ${academicYearId} no encontrado`
        );
      }
      assignment.academicYear = academicYear;
    }

    // Aplicar otras actualizaciones
    Object.assign(assignment, updateData);

    return this.assignmentRepository.save(assignment);
  }

  async removeAssignment(id: string): Promise<void> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'Las asignaciones académicas no se borran físicamente. Finalice o archive el grupo.'
    );
    const assignment = await this.findOneAssignment(id);
    await this.assignmentRepository.remove(assignment);
  }

  async findAssignmentsByTeacher(
    teacherId: string,
    academicYearId?: string
  ): Promise<SubjectAssignment[]> {
    return this.assignmentRepository.find({
      where: {
        teacher: { id: teacherId },
        academicYear: academicYearId
          ? { id: academicYearId }
          : { isCurrent: true, isArchived: false },
      },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'subject.course',
        'classGroup',
        'classGroup.courses',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
        'classGroups', // Nueva relación ManyToMany
        'classGroups.courses',
        'academicYear',
      ],
      order: {
        academicYear: { startDate: 'DESC' },
        classGroup: { name: 'ASC' },
        subject: { name: 'ASC' },
      },
    });
  }

  async findAssignmentsByClassGroup(
    classGroupId: string
  ): Promise<SubjectAssignment[]> {
    return this.assignmentRepository.find({
      where: { classGroup: { id: classGroupId } },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'academicYear',
      ],
      order: { subject: { name: 'ASC' } },
    });
  }

  async findAssignmentsByAcademicYear(
    academicYearId: string
  ): Promise<SubjectAssignment[]> {
    return this.assignmentRepository.find({
      where: { academicYear: { id: academicYearId } },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'classGroup',
        'classGroup.courses',
      ],
      order: {
        classGroup: { name: 'ASC' },
        subject: { name: 'ASC' },
      },
    });
  }

  // === MULTIPLE ASSIGNMENTS METHODS ===

  async createMultipleAssignments(
    createMultipleAssignmentDto: CreateMultipleAssignmentDto
  ): Promise<{
    assignments: SubjectAssignment[];
    studentAssignments: StudentSubjectAssignment[];
  }> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La creación múltiple legacy se ha retirado porque no era atómica ni auditable.'
    );
    const {
      teacherId,
      subjectIds,
      classGroupIds,
      selectedStudentsByGroup,
      academicYearId,
      ...assignmentData
    } = createMultipleAssignmentDto;

    // Verificar que el profesor existe
    const teacher = await this.teacherRepository.findOne({
      where: { id: teacherId },
      relations: ['user', 'user.profile'],
    });
    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Verificar que las asignaturas existen
    const subjects = await this.subjectRepository.findBy({
      id: In(subjectIds),
    });
    if (subjects.length !== subjectIds.length) {
      throw new NotFoundException('Una o más asignaturas no existen');
    }

    // Verificar que los grupos de clase existen
    const classGroups = await this.classGroupRepository.find({
      where: { id: In(classGroupIds) },
      relations: ['students', 'students.user', 'students.user.profile'],
    });
    if (classGroups.length !== classGroupIds.length) {
      throw new NotFoundException('Uno o más grupos de clase no existen');
    }

    // Verificar año académico
    const academicYear = await this.academicYearRepository.findOne({
      where: { id: academicYearId },
    });
    if (!academicYear) {
      throw new NotFoundException('Año académico no encontrado');
    }

    const createdAssignments: SubjectAssignment[] = [];

    // Crear asignaciones para cada combinación de asignatura y grupo
    for (const subjectId of subjectIds) {
      for (const classGroupId of classGroupIds) {
        // Verificar si ya existe esta asignación
        const existingAssignment = await this.assignmentRepository.findOne({
          where: { teacherId, subjectId, classGroupId, academicYearId },
        });

        if (!existingAssignment) {
          // Crear asignación general
          const assignment = this.assignmentRepository.create({
            teacherId,
            subjectId,
            classGroupId,
            academicYearId,
            ...assignmentData,
          });

          const savedAssignment = await this.assignmentRepository.save(
            assignment
          );
          createdAssignments.push(savedAssignment);

          try {
            await this.gradebookStructureBackfillService.ensureDefaultTabsForAssignment(
              savedAssignment.id
            );
          } catch (e) {
            console.warn(
              `No se pudieron crear las pestañas del cuaderno para ${savedAssignment.id}:`,
              (e as any)?.message
            );
          }
        }
      }
    }

    // B1: student_subject_assignments retirado — la membresía flexible vive ahora en
    // subject_assignment_students (poblada por los endpoints de agrupación, Task 3).
    return {
      assignments: createdAssignments,
      studentAssignments: [],
    };
  }

  async getStudentsByClassGroups(
    classGroupIds: string[]
  ): Promise<Record<string, any[]>> {
    const result: Record<string, any[]> = {};

    try {
      for (const groupId of classGroupIds) {
        // Get class group basic info
        const classGroup = await this.classGroupRepository.findOne({
          where: { id: groupId },
        });

        if (!classGroup) {
          result[groupId] = [];
          continue;
        }

        // Get students using raw query since we need to join through class_students table
        const students = await this.classGroupRepository.query(
          `
          SELECT s.id, s."enrollmentNumber", up."firstName", up."lastName"
          FROM class_students cs
          INNER JOIN students s ON s.id = cs."studentId"
          INNER JOIN users u ON u.id = s."userId"
          INNER JOIN user_profiles up ON up."userId" = u.id
          WHERE cs."classId" = $1 AND u."isActive" = true
          ORDER BY up."firstName", up."lastName"
        `,
          [groupId]
        );

        result[groupId] = students.map(student => ({
          id: student.id,
          name: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
          enrollmentNumber: student.enrollmentNumber,
          classGroupName: classGroup.name,
        }));
      }

      return result;
    } catch (error) {
      console.error('❌ [getStudentsByClassGroups] Error:', error);
      throw error;
    }
  }

  // === METHODS FOR EVALUATIONS INTEGRATION ===

  /**
   * Get the subjects currently available to a student.
   *
   * `subject_group_memberships` is the canonical, effective-dated roster for
   * groups created through Academic Organization.  The old base-class and
   * `subject_assignment_students` lookups are intentionally retained only for
   * genuinely legacy assignments that have not acquired a canonical roster.
   */
  async findSubjectsByStudent(studentId: string): Promise<Subject[]> {
    const today = todayAtSchool();
    const rows: Array<{ subjectId: string }> =
      await this.assignmentRepository.query(
        `SELECT DISTINCT assignment."subjectId" AS "subjectId"
           FROM subject_assignments assignment
           JOIN academic_years academic_year
             ON academic_year.id = assignment."academicYearId"
          WHERE academic_year."isCurrent" = true
            AND academic_year."isArchived" = false
            AND $2::date BETWEEN academic_year."startDate" AND academic_year."endDate"
            AND COALESCE(assignment."organizationStatus", 'legacy') IN ('legacy', 'active')
            AND assignment."archivedAt" IS NULL
            AND $2::date >= COALESCE(assignment."validFrom", academic_year."startDate")
            AND $2::date <= COALESCE(assignment."validTo", academic_year."endDate")
            AND (
              EXISTS (
                SELECT 1
                  FROM subject_group_memberships membership
                 WHERE membership."subjectAssignmentId" = assignment.id
                   AND membership."academicYearId" = assignment."academicYearId"
                   AND membership."studentId" = $1
                   AND membership.status = 'active'
                   AND membership."effectiveFrom" <= $2::date
                   AND (
                     membership."effectiveTo" IS NULL
                     OR $2::date < membership."effectiveTo"
                   )
              )
              OR (
                assignment."teachingAssignmentId" IS NULL
                AND COALESCE(assignment."organizationStatus", 'legacy') = 'legacy'
                AND NOT EXISTS (
                  SELECT 1
                    FROM subject_group_memberships canonical_membership
                   WHERE canonical_membership."subjectAssignmentId" = assignment.id
                )
                AND (
                  EXISTS (
                    SELECT 1
                      FROM subject_assignment_students projected_roster
                     WHERE projected_roster."subjectAssignmentId" = assignment.id
                       AND projected_roster."studentId" = $1
                  )
                  OR (
                    NOT EXISTS (
                      SELECT 1
                        FROM subject_assignment_students any_projected_roster
                       WHERE any_projected_roster."subjectAssignmentId" = assignment.id
                    )
                    AND (
                      EXISTS (
                        SELECT 1
                          FROM class_students base_member
                         WHERE base_member."classId" = assignment."classGroupId"
                           AND base_member."studentId" = $1
                      )
                      OR EXISTS (
                        SELECT 1
                          FROM subject_assignment_class_groups assignment_group
                          JOIN class_students multi_group_member
                            ON multi_group_member."classId" = assignment_group."classGroupId"
                         WHERE assignment_group."subjectAssignmentId" = assignment.id
                           AND multi_group_member."studentId" = $1
                      )
                    )
                    AND NOT EXISTS (
                      SELECT 1
                        FROM subject_assignment_students scoped_projection
                        JOIN subject_assignments projected_assignment
                          ON projected_assignment.id = scoped_projection."subjectAssignmentId"
                       WHERE scoped_projection."studentId" = $1
                         AND projected_assignment."subjectId" = assignment."subjectId"
                         AND projected_assignment."academicYearId" = assignment."academicYearId"
                    )
                  )
                )
              )
            )`,
        [studentId, today]
      );

    const subjectIds = [
      ...new Set(rows.map(row => row.subjectId).filter(Boolean)),
    ];
    if (!subjectIds.length) return [];

    return this.subjectRepository.find({
      where: { id: In(subjectIds) },
      relations: ['course', 'course.cycle', 'course.cycle.educationalLevel'],
      order: {
        course: { order: 'ASC' },
        name: 'ASC',
      },
    });
  }

  /**
   * Get subjects that a teacher teaches to a specific class group
   */
  async findSubjectsByTeacherAndGroup(
    teacherId: string,
    classGroupId: string
  ): Promise<Subject[]> {
    const assignments = await this.assignmentRepository.find({
      where: {
        teacher: { id: teacherId },
        classGroup: { id: classGroupId },
      },
      relations: ['subject', 'subject.course'],
    });

    return assignments.map(assignment => assignment.subject);
  }

  /**
   * Get subjects that a teacher can evaluate (all subjects they teach)
   */
  async findSubjectsByTeacher(teacherId: string): Promise<Subject[]> {
    const assignments = await this.assignmentRepository.find({
      where: {
        teacher: { id: teacherId },
        academicYear: { isCurrent: true, isArchived: false },
      },
      relations: ['subject', 'subject.course', 'classGroup'],
    });

    // Extract unique subjects
    const subjects = Array.from(
      new Map(
        assignments.map(assignment => [
          assignment.subject.id,
          assignment.subject,
        ])
      ).values()
    );

    return subjects;
  }

  /**
   * Get detailed assignment information for evaluations
   */
  async findAssignmentDetails(
    teacherId: string,
    subjectId: string,
    classGroupId: string
  ): Promise<SubjectAssignment | null> {
    return this.assignmentRepository.findOne({
      where: {
        teacher: { id: teacherId },
        subject: { id: subjectId },
        classGroup: { id: classGroupId },
      },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'subject',
        'subject.course',
        'classGroup',
        'classGroup.course',
        'academicYear',
      ],
    });
  }

  /**
   * Get statistics for subjects system
   */
  async getSubjectStatistics() {
    const [
      totalSubjects,
      totalAssignments,
      subjectsWithoutAssignments,
      teachersWithAssignments,
    ] = await Promise.all([
      this.subjectRepository.count(),
      this.assignmentRepository.count(),
      this.subjectRepository
        .createQueryBuilder('subject')
        .leftJoin(
          'subject_assignments',
          'assignment',
          'assignment."subjectId" = subject.id'
        )
        .where('assignment.id IS NULL')
        .getCount(),
      this.assignmentRepository
        .createQueryBuilder('assignment')
        .select('COUNT(DISTINCT assignment.teacherId)', 'count')
        .getRawOne(),
    ]);

    return {
      totalSubjects,
      totalAssignments,
      subjectsWithoutAssignments,
      teachersWithAssignments: parseInt(teachersWithAssignments?.count || '0'),
      assignmentsPerSubject:
        totalSubjects > 0 ? (totalAssignments / totalSubjects).toFixed(2) : '0',
    };
  }

  /**
   * Check if a teacher can evaluate a specific subject for a specific student
   */
  async canTeacherEvaluateSubject(
    teacherId: string,
    subjectId: string,
    studentId: string
  ): Promise<boolean> {
    // Get student's class groups
    const studentGroups = await this.classGroupRepository.find({
      where: { students: { id: studentId } },
      select: ['id'],
    });

    if (studentGroups.length === 0) {
      return false;
    }

    // Check if teacher has assignment for this subject in any of student's groups
    const assignment = await this.assignmentRepository.findOne({
      where: {
        teacher: { id: teacherId },
        subject: { id: subjectId },
        classGroup: { id: In(studentGroups.map(group => group.id)) },
      },
    });

    return !!assignment;
  }

  // ==================== GOOGLE DRIVE FOLDER MANAGEMENT ====================

  /**
   * Check if a subject has any files in Google Drive
   */
  async checkSubjectFolderContents(subjectId: string): Promise<{
    hasFiles: boolean;
    fileCount: number;
    folders: { educationalLevel: string; fileCount: number }[];
  }> {
    await this.findOneSubject(subjectId);
    throw new NotImplementedException(
      'La inspección de carpetas de Google Drive no está disponible'
    );
    /*
    const subject = await this.findOneSubject(subjectId);
    const currentAcademicYear = this.folderOrganizationService.getCurrentAcademicYear();
    const normalizedSubjectName = this.folderOrganizationService.normalizeSubjectName(subject.name);
    
    const result = {
      hasFiles: false,
      fileCount: 0,
      folders: [] as { educationalLevel: string; fileCount: number }[]
    };
    
    const educationalLevels = ['Educación Primaria', 'Educación Secundaria (ESO)'];
    
    for (const educationalLevel of educationalLevels) {
      try {
        const folderStructure = this.folderOrganizationService.buildFolderStructure(
          currentAcademicYear,
          educationalLevel,
          normalizedSubjectName,
          'General'
        );
        
        const folderPath = this.folderOrganizationService.buildFolderPath(folderStructure);
        
        // Navigate to the subject folder
        let currentParentId = '0AECljEUrD7hRUk9PVA';
        
        for (const folderName of folderPath.hierarchy) {
          const folderId = await this.googleDriveService.findFolderByName(folderName, currentParentId);
          if (folderId) {
            currentParentId = folderId;
          } else {
            break;
          }
        }
        
        if (currentParentId !== '0AECljEUrD7hRUk9PVA') {
          const contents = await this.googleDriveService.getFolderContents(currentParentId);
          const fileCount = contents.length;
          
          result.folders.push({
            educationalLevel,
            fileCount
          });
          
          result.fileCount += fileCount;
          if (fileCount > 0) {
            result.hasFiles = true;
          }
        }
        
      } catch (error) {
        console.warn(`Warning: Could not check folder contents for ${educationalLevel}:`, error.message);
      }
    }
    
    return result;
    */
  }

  // ==================== B1: AGRUPACIONES FLEXIBLES (kanban) ====================

  private toStudentCard(student: Student): {
    id: string;
    firstName: string;
    lastName: string;
    enrollmentNumber: string;
    baseGroup: string | null;
  } {
    const cg = (student.classGroups && student.classGroups[0]) || null;
    return {
      id: student.id,
      firstName: student.user?.profile?.firstName || '',
      lastName: student.user?.profile?.lastName || '',
      enrollmentNumber: student.enrollmentNumber,
      baseGroup: cg ? cg.name : null,
    };
  }

  async getSubjectGroups(subjectId: string, academicYearId: string) {
    const assignments = await this.assignmentRepository.find({
      where: { subjectId, academicYearId },
      relations: [
        'teacher',
        'teacher.user',
        'teacher.user.profile',
        'students',
        'students.user',
        'students.user.profile',
        'students.classGroups',
        'classGroup',
        'classGroup.students',
        'classGroup.students.user',
        'classGroup.students.user.profile',
        'classGroup.students.classGroups',
        'classGroups',
        'classGroups.students',
        'classGroups.students.user',
        'classGroups.students.user.profile',
        'classGroups.students.classGroups',
      ],
    });

    // Pool de candidatos = unión de alumnos activos de los grupos base de TODAS las asignaciones
    const poolMap = new Map<string, Student>();
    const addActive = (list?: Student[]) => {
      (list || []).forEach(s => {
        if (s.user?.isActive === true && !poolMap.has(s.id))
          poolMap.set(s.id, s);
      });
    };
    for (const a of assignments) {
      addActive(a.classGroup?.students);
      (a.classGroups || []).forEach(cg => addActive(cg.students));
      addActive(a.students); // por si un explícito no está en ningún grupo base
    }

    // Agrupaciones con nombre = columnas; recogemos quién está colocado
    const placed = new Set<string>();
    const groups = assignments
      .filter(a => a.name != null)
      .map(a => {
        const members = (a.students || []).filter(
          s => s.user?.isActive === true
        );
        members.forEach(s => placed.add(s.id));
        const teacherProfile = a.teacher?.user?.profile;
        return {
          assignmentId: a.id,
          name: a.name as string,
          teacher: a.teacher
            ? {
                id: a.teacher.id,
                name: `${teacherProfile?.firstName || ''} ${
                  teacherProfile?.lastName || ''
                }`.trim(),
              }
            : null,
          students: members.map(s => this.toStudentCard(s)),
        };
      });

    const bolsa = Array.from(poolMap.values())
      .filter(s => !placed.has(s.id))
      .map(s => this.toStudentCard(s));

    return { subjectId, academicYearId, groups, bolsa };
  }

  async createSubjectGroup(
    subjectId: string,
    dto: CreateSubjectGroupDto
  ): Promise<SubjectAssignment> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'Las agrupaciones se crean ahora desde Organización académica.'
    );
    const subject = await this.subjectRepository.findOne({
      where: { id: subjectId },
    });
    if (!subject) throw new NotFoundException('Asignatura no encontrada');
    const teacher = await this.teacherRepository.findOne({
      where: { id: dto.teacherId },
    });
    if (!teacher) throw new NotFoundException('Profesor no encontrado');
    const academicYear = await this.academicYearRepository.findOne({
      where: { id: dto.academicYearId },
    });
    if (!academicYear)
      throw new NotFoundException('Año académico no encontrado');

    const baseIds = dto.baseClassGroupIds || [];
    const baseGroups = baseIds.length
      ? await this.classGroupRepository.find({ where: { id: In(baseIds) } })
      : [];

    const assignment = this.assignmentRepository.create({
      name: dto.name,
      teacherId: dto.teacherId,
      subjectId,
      academicYearId: dto.academicYearId,
      classGroupId: baseGroups[0]?.id ?? null, // legacy scalar: primer grupo base (o null)
      classGroups: baseGroups, // M2M: orígenes de la Bolsa
      weeklyHours: 0,
    });
    const saved = await this.assignmentRepository.save(assignment);

    try {
      await this.gradebookStructureBackfillService.ensureDefaultTabsForAssignment(
        saved.id
      );
    } catch (e) {
      console.warn(
        `No se pudieron crear las pestañas del cuaderno para la agrupación ${saved.id}:`,
        (e as any)?.message
      );
    }

    return saved;
  }

  async updateSubjectGroup(
    assignmentId: string,
    dto: UpdateSubjectGroupDto
  ): Promise<SubjectAssignment> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La edición legacy de agrupaciones se ha retirado.'
    );
    const assignment = await this.assignmentRepository.findOne({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Agrupación no encontrada');
    if (assignment.name == null) {
      throw new BadRequestException(
        'La asignación indicada no es una agrupación flexible'
      );
    }
    if (dto.name !== undefined) assignment.name = dto.name;
    if (dto.teacherId !== undefined) {
      const teacher = await this.teacherRepository.findOne({
        where: { id: dto.teacherId },
      });
      if (!teacher) throw new NotFoundException('Profesor no encontrado');
      assignment.teacherId = dto.teacherId;
    }
    return this.assignmentRepository.save(assignment);
  }

  async deleteSubjectGroup(
    assignmentId: string
  ): Promise<{ deleted: boolean }> {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'Los grupos con contexto académico no se borran físicamente. Finalice o archive el grupo.'
    );
    const assignment = await this.assignmentRepository.findOne({
      where: { id: assignmentId },
    });
    if (!assignment) throw new NotFoundException('Agrupación no encontrada');
    if (assignment.name == null) {
      throw new BadRequestException(
        'La asignación indicada no es una agrupación flexible'
      );
    }
    await this.assignmentRepository.manager.transaction(async m => {
      // Las categorías del cuaderno (RESTRICT) bloquean el borrado en cascada de los tabs; se borran primero.
      await m.query(
        'DELETE FROM gradebook_categories WHERE "tabId" IN (SELECT id FROM gradebook_tabs WHERE "subjectAssignmentId" = $1)',
        [assignmentId]
      );
      // Las sesiones de horario (FK NO ACTION) bloquean el borrado de la asignación; se borran primero.
      await m.query(
        'DELETE FROM schedule_sessions WHERE "subjectAssignmentId" = $1',
        [assignmentId]
      );
      // Borrar la asignación cascada a gradebook_tabs (CASCADE) y subject_assignment_students (CASCADE).
      await m.query('DELETE FROM subject_assignments WHERE id = $1', [
        assignmentId,
      ]);
    });
    return { deleted: true };
  }

  private timeRangesOverlap(
    aStart: string,
    aEnd: string,
    bStart: string,
    bEnd: string
  ): boolean {
    // "HH:MM:SS" comparables lexicográficamente (ancho fijo)
    return aStart < bEnd && bStart < aEnd;
  }

  private dayLabel(d: number): string {
    return (
      ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes'][d] || `día ${d}`
    );
  }

  async setSubjectGroupStudents(
    assignmentId: string,
    dto: SetGroupStudentsDto
  ) {
    this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La composición del grupo debe modificarse mediante matrículas históricas o transferencias.'
    );
    const assignment = await this.assignmentRepository.findOne({
      where: { id: assignmentId },
      relations: ['students'],
    });
    if (!assignment) throw new NotFoundException('Agrupación no encontrada');
    if (assignment.name == null) {
      throw new BadRequestException(
        'La asignación indicada no es una agrupación flexible'
      );
    }

    const students = dto.studentIds.length
      ? await this.studentRepository.find({
          where: { id: In(dto.studentIds) },
          relations: ['user', 'user.profile', 'classGroups'],
        })
      : [];

    // GUARD DURO: un alumno no puede quedar en dos clases a la misma hora.
    const targetSlots = await this.schedulesService.getAssignmentSlots(
      assignmentId
    );
    if (targetSlots.length) {
      for (const s of students) {
        const otherSlots = await this.schedulesService.getStudentScheduleSlots(
          s.id,
          assignmentId
        );
        for (const t of targetSlots) {
          const targetStart = t.startTime || t.timeSlot?.startTime;
          const targetEnd = t.endTime || t.timeSlot?.endTime;
          if (!targetStart || !targetEnd) continue;
          for (const o of otherSlots) {
            const otherStart = o.startTime || o.timeSlot?.startTime;
            const otherEnd = o.endTime || o.timeSlot?.endTime;
            if (!otherStart || !otherEnd) continue;
            if (
              t.dayOfWeek === o.dayOfWeek &&
              this.timeRangesOverlap(
                targetStart,
                targetEnd,
                otherStart,
                otherEnd
              )
            ) {
              const nombre =
                `${s.user?.profile?.firstName || ''} ${
                  s.user?.profile?.lastName || ''
                }`.trim() || 'El alumno';
              const otra = o.subjectAssignment?.subject?.name || 'otra clase';
              throw new BadRequestException(
                `${nombre} ya tiene ${otra} el ${this.dayLabel(
                  t.dayOfWeek
                )} a las ${targetStart.slice(
                  0,
                  5
                )} — no puede estar en dos clases a la vez`
              );
            }
          }
        }
      }
    }

    // Invariante: un alumno, una agrupación por asignatura×año → quitarlos de las hermanas
    const siblings = await this.assignmentRepository.find({
      where: {
        subjectId: assignment.subjectId,
        academicYearId: assignment.academicYearId,
      },
      relations: ['students'],
    });
    for (const sib of siblings) {
      if (sib.id === assignmentId) continue;
      const before = sib.students?.length ?? 0;
      sib.students = (sib.students || []).filter(
        s => !dto.studentIds.includes(s.id)
      );
      if ((sib.students?.length ?? 0) !== before)
        await this.assignmentRepository.save(sib);
    }

    assignment.students = students;
    await this.assignmentRepository.save(assignment);

    return {
      assignmentId,
      students: students.map(s => this.toStudentCard(s)),
    };
  }
}
