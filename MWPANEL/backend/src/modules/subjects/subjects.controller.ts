import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  Request,
  ParseUUIDPipe,
  ForbiddenException,
  GoneException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { SubjectsService } from './subjects.service';
import { CreateSubjectDto } from './dto/create-subject.dto';
import { UpdateSubjectDto } from './dto/update-subject.dto';
import { CreateSubjectAssignmentDto } from './dto/create-subject-assignment.dto';
import { CreateMultipleAssignmentDto } from './dto/create-multiple-assignment.dto';
import { UpdateSubjectAssignmentDto } from './dto/update-subject-assignment.dto';
import { CreateSubjectGroupDto, UpdateSubjectGroupDto, SetGroupStudentsDto } from './dto/subject-group.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { TeacherAccessService } from '../../common/teacher-access/teacher-access.service';
import { FamilyAccessService } from '../../common/family-access/family-access.service';
import { Subject } from '../students/entities/subject.entity';

@ApiTags('subjects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('subjects')
export class SubjectsController {
  constructor(
    private readonly subjectsService: SubjectsService,
    private readonly teacherAccess: TeacherAccessService,
    private readonly familyAccess: FamilyAccessService,
  ) {}

  private retiredAcademicWriter(canonicalRoute: string, message: string): never {
    throw new GoneException({
      statusCode: 410,
      code: 'LEGACY_ACADEMIC_WRITER_RETIRED',
      message,
      canonicalRoute,
    });
  }

  private userId(user: any): string {
    return user?.sub || user?.userId || user?.id;
  }

  private async teacherId(user: any): Promise<string | null> {
    return user?.teacherId || this.teacherAccess.getTeacherIdForUser(this.userId(user));
  }

  private filterAssignmentRosters(assignment: any, allowedStudentIds: Set<string>) {
    const filterStudents = (students?: any[]) =>
      students?.filter((student) => allowedStudentIds.has(student.id));
    return {
      ...assignment,
      ...(assignment.students ? { students: filterStudents(assignment.students) } : {}),
      ...(assignment.classGroup
        ? {
            classGroup: {
              ...assignment.classGroup,
              ...(assignment.classGroup.students
                ? { students: filterStudents(assignment.classGroup.students) }
                : {}),
            },
          }
        : {}),
      ...(assignment.classGroups
        ? {
            classGroups: assignment.classGroups.map((group: any) => ({
              ...group,
              ...(group.students ? { students: filterStudents(group.students) } : {}),
            })),
          }
        : {}),
    };
  }

  private async filterTeacherAssignmentRosters(user: any, assignments: any[]) {
    if (user?.role !== UserRole.TEACHER) return assignments;
    const allowedStudentIds = new Set(
      await this.teacherAccess.getAccessibleStudentIds(this.userId(user)),
    );
    return assignments.map((assignment) =>
      this.filterAssignmentRosters(assignment, allowedStudentIds),
    );
  }

  private async subjectsForUser(user: any): Promise<Subject[]> {
    if (user?.role === UserRole.ADMIN) return this.subjectsService.findAllSubjects();
    if (user?.role === UserRole.TEACHER) {
      const teacherId = user?.teacherId || await this.teacherAccess.getTeacherIdForUser(this.userId(user));
      return teacherId ? this.subjectsService.findSubjectsByTeacher(teacherId) : [];
    }
    if (user?.role === UserRole.STUDENT) {
      return user?.studentId ? this.subjectsService.findSubjectsByStudent(user.studentId) : [];
    }
    if (user?.role === UserRole.FAMILY) {
      const studentIds = await this.familyAccess.getAccessibleStudentIds(this.userId(user));
      const lists = await Promise.all(studentIds.map((id) => this.subjectsService.findSubjectsByStudent(id)));
      return Array.from(new Map(lists.flat().map((subject) => [subject.id, subject])).values());
    }
    return [];
  }

  private async assertStudentAccess(user: any, studentId: string): Promise<void> {
    if (user?.role === UserRole.ADMIN) return;
    let allowed = false;
    if (user?.role === UserRole.TEACHER) {
      allowed = await this.teacherAccess.canTeacherAccessStudent(this.userId(user), studentId);
    } else if (user?.role === UserRole.STUDENT) {
      allowed = user?.studentId === studentId;
    } else if (user?.role === UserRole.FAMILY) {
      allowed = await this.familyAccess.canFamilyAccessStudent(this.userId(user), studentId);
    }
    if (!allowed) throw new ForbiddenException('No tienes acceso a este alumno');
  }

  private async assertTeacherOwnsAssignment(user: any, assignmentId: string): Promise<void> {
    if (user?.role === UserRole.ADMIN) return;
    if (
      user?.role !== UserRole.TEACHER ||
      !(await this.teacherAccess.canTeacherAccessSubjectAssignment(this.userId(user), assignmentId))
    ) {
      throw new ForbiddenException('No tienes acceso a esta asignación');
    }
  }

  private async assertTeacherOwnsGroup(user: any, groupId: string): Promise<void> {
    if (user?.role === UserRole.ADMIN) return;
    if (
      user?.role !== UserRole.TEACHER ||
      !(await this.teacherAccess.canTeacherAccessClassGroup(this.userId(user), groupId))
    ) {
      throw new ForbiddenException('No tienes acceso a este grupo');
    }
  }

  private async assertTeacherOwnsRequestedGroups(
    user: any,
    body: { classGroupId?: string; classGroupIds?: string[] },
  ): Promise<void> {
    if (user?.role === UserRole.ADMIN) return;
    const groupIds = Array.from(new Set([
      ...(body.classGroupIds || []),
      ...(body.classGroupId ? [body.classGroupId] : []),
    ]));
    for (const groupId of groupIds) {
      await this.assertTeacherOwnsGroup(user, groupId);
    }
  }

  // ==================== SUBJECTS ====================

  @Get()
  @ApiOperation({ summary: 'Obtener todas las asignaturas' })
  @ApiResponse({ status: 200, description: 'Lista de asignaturas obtenida exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  findAllSubjects(@Request() req: any) {
    return this.subjectsForUser(req.user);
  }

  @Post()
  @ApiOperation({ summary: 'Crear nueva asignatura' })
  @ApiResponse({ status: 201, description: 'Asignatura creada exitosamente' })
  @Roles(UserRole.ADMIN)
  createSubject(@Body() createSubjectDto: CreateSubjectDto) {
    return this.subjectsService.createSubject(createSubjectDto);
  }

  // ==================== FLUJO PROFESOR (cuelga del año académico activo) ====================

  @Post('teacher/subject')
  @ApiOperation({ summary: 'El profesor crea una asignatura (catálogo) él mismo' })
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  createSubjectAsTeacher(@Body() createSubjectDto: CreateSubjectDto, @Request() req) {
    return this.retiredAcademicWriter(
      '/teacher/groups',
      'El profesorado ya no puede crear asignaturas del catálogo. Solicite la asignación a administración y cree el grupo desde Mis grupos docentes.',
    );
  }

  @Post('teacher/assignment')
  @ApiOperation({ summary: 'El profesor se asigna a sí mismo una asignatura+grupo en el año académico activo' })
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  async createAssignmentAsTeacher(
    @Body() body: { subjectId: string; classGroupId?: string; classGroupIds?: string[]; weeklyHours?: number; notes?: string },
    @Request() req,
  ) {
    return this.retiredAcademicWriter(
      '/teacher/groups',
      'La autoasignación docente se ha retirado. Abra Mis grupos docentes y utilice una asignación autorizada.',
    );
  }

  @Post('teacher/quick-setup')
  @ApiOperation({ summary: 'Flujo unificado: el profesor crea/elige asignatura y obtiene la asignación lista para calificar (año activo)' })
  @Roles(UserRole.TEACHER, UserRole.ADMIN)
  async quickSetupForTeacher(
    @Body() body: { subjectId?: string; newSubject?: CreateSubjectDto; classGroupId?: string; classGroupIds?: string[]; weeklyHours?: number },
    @Request() req,
  ) {
    return this.retiredAcademicWriter(
      '/teacher/groups',
      'La configuración rápida se ha retirado porque omitía la autorización docente. Continúe desde Mis grupos docentes.',
    );
  }

  @Get('my-assignments')
  @ApiOperation({ summary: 'Obtener asignaciones del profesor logueado' })
  @ApiResponse({ status: 200, description: 'Asignaciones del profesor obtenidas exitosamente' })
  @ApiQuery({
    name: 'academicYearId',
    required: false,
    description: 'Año histórico explícito; por defecto se usa el curso actual no archivado',
  })
  @Roles(UserRole.TEACHER)
  async getMyAssignments(
    @Request() req,
    @Query('academicYearId') academicYearId?: string,
  ) {
    const teacherId = await this.teacherId(req.user);
    if (!teacherId) return [];
    const assignments = await this.subjectsService.findAssignmentsByTeacher(
      teacherId,
      academicYearId,
    );
    return this.filterTeacherAssignmentRosters(req.user, assignments);
  }

  @Get('my-students')
  @ApiOperation({ summary: 'Obtener TODOS los estudiantes únicos de TODAS las asignaturas del profesor logueado' })
  @ApiResponse({ status: 200, description: 'Lista completa de estudiantes obtenida exitosamente' })
  @Roles(UserRole.TEACHER)
  async getMyStudents(@Request() req) {
    const teacherId = await this.teacherId(req.user);
    if (!teacherId) return [];
    const [students, allowedStudentIds] = await Promise.all([
      this.subjectsService.getAllStudentsByTeacher(teacherId),
      this.teacherAccess.getAccessibleStudentIds(this.userId(req.user)),
    ]);
    const allowed = new Set(allowedStudentIds);
    return students.filter((student) => allowed.has(student.id));
  }

  @Get('by-course/:courseId')
  @ApiOperation({ summary: 'Obtener asignaturas por curso' })
  @ApiResponse({ status: 200, description: 'Asignaturas del curso obtenidas exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findSubjectsByCourse(@Param('courseId') courseId: string, @Request() req: any) {
    if (req.user?.role === UserRole.ADMIN) return this.subjectsService.findSubjectsByCourse(courseId);
    return (await this.subjectsForUser(req.user)).filter((subject) => subject.course?.id === courseId);
  }

  // ==================== B1: AGRUPACIONES FLEXIBLES (kanban) ====================

  @Get(':subjectId/groups')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Agrupaciones flexibles de una asignatura + Bolsa (admin)' })
  getSubjectGroups(
    @Param('subjectId') subjectId: string,
    @Query('academicYearId', new ParseUUIDPipe()) academicYearId: string,
  ) {
    return this.subjectsService.getSubjectGroups(subjectId, academicYearId);
  }

  @Post(':subjectId/groups')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Crear agrupación flexible de una asignatura (admin)' })
  createSubjectGroup(
    @Param('subjectId') subjectId: string,
    @Body() dto: CreateSubjectGroupDto,
  ) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'Las agrupaciones se crean ahora desde Organización académica para conservar autorizaciones, auditoría e historial.',
    );
  }

  @Patch('groups/:assignmentId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Editar agrupación (nombre/profesor) (admin)' })
  updateSubjectGroup(
    @Param('assignmentId') assignmentId: string,
    @Body() dto: UpdateSubjectGroupDto,
  ) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La edición legacy de agrupaciones se ha retirado. Edite el grupo desde Organización académica.',
    );
  }

  @Delete('groups/:assignmentId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Borrar agrupación (admin)' })
  deleteSubjectGroup(@Param('assignmentId') assignmentId: string) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'Los grupos con contexto académico no se borran físicamente. Finalice o archive el grupo desde Organización académica.',
    );
  }

  @Patch('groups/:assignmentId/students')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Colocar/mover alumnos en una agrupación (admin)' })
  setSubjectGroupStudents(
    @Param('assignmentId') assignmentId: string,
    @Body() dto: SetGroupStudentsDto,
  ) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La composición del grupo debe modificarse mediante altas o transferencias históricas en Organización académica.',
    );
  }

  @Get('statistics')
  @ApiOperation({ summary: 'Obtener estadísticas del sistema de asignaturas' })
  @ApiResponse({ status: 200, description: 'Estadísticas obtenidas exitosamente' })
  @Roles(UserRole.ADMIN)
  getSubjectStatistics() {
    return this.subjectsService.getSubjectStatistics();
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar asignatura' })
  @ApiResponse({ status: 200, description: 'Asignatura actualizada exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignatura no encontrada' })
  @Roles(UserRole.ADMIN)
  updateSubject(@Param('id') id: string, @Body() updateSubjectDto: UpdateSubjectDto) {
    return this.subjectsService.updateSubject(id, updateSubjectDto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar asignatura' })
  @ApiResponse({ status: 200, description: 'Asignatura eliminada exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignatura no encontrada' })
  @Roles(UserRole.ADMIN)
  removeSubject(
    @Param('id') id: string,
    @Query('deleteFromDrive') deleteFromDrive?: string
  ) {
    const shouldDeleteFromDrive = deleteFromDrive === 'true';
    return this.subjectsService.removeSubject(id, shouldDeleteFromDrive);
  }

  @Get(':id/folder-contents')
  @ApiOperation({ summary: 'Verificar contenido de carpetas en Google Drive para una asignatura' })
  @ApiResponse({ status: 200, description: 'Información de carpetas obtenida exitosamente' })
  @Roles(UserRole.ADMIN)
  checkSubjectFolderContents(@Param('id') id: string) {
    return this.subjectsService.checkSubjectFolderContents(id);
  }

  // ==================== SUBJECT ASSIGNMENTS ====================

  @Get('assignments/all')
  @ApiOperation({ summary: 'Obtener todas las asignaciones de asignaturas' })
  @ApiResponse({ status: 200, description: 'Lista de asignaciones obtenida exitosamente' })
  @ApiQuery({
    name: 'academicYearId',
    required: false,
    description: 'Año histórico explícito; por defecto se usa el curso actual no archivado',
  })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findAllAssignments(
    @Request() req: any,
    @Query('academicYearId') academicYearId?: string,
  ) {
    if (req.user?.role === UserRole.TEACHER) {
      const teacherId = await this.teacherId(req.user);
      if (!teacherId) return [];
      const assignments = await this.subjectsService.findAssignmentsByTeacher(
        teacherId,
        academicYearId,
      );
      return this.filterTeacherAssignmentRosters(req.user, assignments);
    }
    return this.subjectsService.findAllAssignments(academicYearId);
  }

  @Post('assignments')
  @ApiOperation({ summary: 'Crear nueva asignación de asignatura' })
  @ApiResponse({ status: 201, description: 'Asignación creada exitosamente' })
  @Roles(UserRole.ADMIN)
  createAssignment(@Body() createAssignmentDto: CreateSubjectAssignmentDto) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La creación directa de asignaciones se ha retirado. Cree primero una autorización docente y después el grupo.',
    );
  }

  @Post('assignments/multiple')
  @ApiOperation({ summary: 'Crear múltiples asignaciones con selección específica de estudiantes' })
  @ApiResponse({ status: 201, description: 'Asignaciones múltiples creadas exitosamente' })
  @Roles(UserRole.ADMIN)
  createMultipleAssignments(@Body() createMultipleAssignmentDto: CreateMultipleAssignmentDto) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La creación múltiple legacy se ha retirado porque no era atómica ni auditable. Utilice Organización académica.',
    );
  }

  @Get('assignments/teacher/:teacherId')
  @ApiOperation({ summary: 'Obtener asignaciones por profesor' })
  @ApiResponse({ status: 200, description: 'Asignaciones del profesor obtenidas exitosamente' })
  @ApiQuery({
    name: 'academicYearId',
    required: false,
    description: 'Año histórico explícito; por defecto se usa el curso actual no archivado',
  })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findAssignmentsByTeacher(
    @Param('teacherId') teacherId: string,
    @Request() req: any,
    @Query('academicYearId') academicYearId?: string,
  ) {
    if (req.user?.role === UserRole.TEACHER) {
      const actorTeacherId = await this.teacherId(req.user);
      if (!actorTeacherId || teacherId !== actorTeacherId) {
        throw new ForbiddenException('No tienes acceso a las asignaciones de este profesor');
      }
    }
    const assignments = await this.subjectsService.findAssignmentsByTeacher(
      teacherId,
      academicYearId,
    );
    return this.filterTeacherAssignmentRosters(req.user, assignments);
  }

  @Get('assignments/class-group/:classGroupId')
  @ApiOperation({ summary: 'Obtener asignaciones por grupo de clase' })
  @ApiResponse({ status: 200, description: 'Asignaciones del grupo obtenidas exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findAssignmentsByClassGroup(@Param('classGroupId') classGroupId: string, @Request() req: any) {
    await this.assertTeacherOwnsGroup(req.user, classGroupId);
    const assignments = await this.subjectsService.findAssignmentsByClassGroup(classGroupId);
    if (req.user?.role !== UserRole.TEACHER) return assignments;
    const teacherId = await this.teacherId(req.user);
    return teacherId
      ? assignments.filter(
          (assignment) => assignment.teacherId === teacherId || assignment.teacher?.id === teacherId,
        )
      : [];
  }

  @Get('assignments/academic-year/:academicYearId')
  @ApiOperation({ summary: 'Obtener asignaciones por año académico' })
  @ApiResponse({ status: 200, description: 'Asignaciones del año académico obtenidas exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findAssignmentsByAcademicYear(@Param('academicYearId') academicYearId: string, @Request() req: any) {
    if (req.user?.role === UserRole.TEACHER) {
      const teacherId = await this.teacherId(req.user);
      if (!teacherId) return [];
      const assignments = await this.subjectsService.findAssignmentsByTeacher(teacherId);
      const filtered = assignments.filter(
        (assignment) => assignment.academicYearId === academicYearId || assignment.academicYear?.id === academicYearId,
      );
      return this.filterTeacherAssignmentRosters(req.user, filtered);
    }
    return this.subjectsService.findAssignmentsByAcademicYear(academicYearId);
  }

  @Get('assignments/students-by-groups')
  @ApiOperation({ summary: 'Obtener estudiantes agrupados por grupos de clase' })
  @ApiResponse({ status: 200, description: 'Estudiantes obtenidos exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async getStudentsByClassGroups(@Query('classGroupIds') classGroupIds: string, @Request() req: any) {
    const groupIds = classGroupIds.split(',').map((id) => id.trim()).filter(Boolean);
    if (req.user?.role === UserRole.TEACHER) {
      const allowed = new Set(await this.teacherAccess.getAccessibleClassGroupIds(this.userId(req.user)));
      if (groupIds.some((id) => !allowed.has(id))) {
        throw new ForbiddenException('No tienes acceso a uno o más grupos');
      }
    }
    const result = await this.subjectsService.getStudentsByClassGroups(groupIds);
    if (req.user?.role !== UserRole.TEACHER) return result;
    const allowedStudentIds = new Set(
      await this.teacherAccess.getAccessibleStudentIds(this.userId(req.user)),
    );
    return Object.fromEntries(
      Object.entries(result).map(([groupId, students]) => [
        groupId,
        students.filter((student) => allowedStudentIds.has(student.id)),
      ]),
    );
  }

  @Get('assignments/:id/students')
  @ApiOperation({ summary: 'Obtener estudiantes de una asignación de asignatura' })
  @ApiResponse({ status: 200, description: 'Estudiantes obtenidos exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignación no encontrada' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async getStudentsByAssignment(@Param('id') assignmentId: string, @Request() req: any) {
    await this.assertTeacherOwnsAssignment(req.user, assignmentId);
    const students = await this.subjectsService.getStudentsByAssignment(assignmentId);
    if (req.user?.role !== UserRole.TEACHER) return students;
    const allowedStudentIds = new Set(
      await this.teacherAccess.getAccessibleStudentIds(this.userId(req.user)),
    );
    return students.filter((student) => allowedStudentIds.has(student.id));
  }

  @Get('assignments/:id')
  @ApiOperation({ summary: 'Obtener asignación por ID' })
  @ApiResponse({ status: 200, description: 'Asignación obtenida exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignación no encontrada' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findOneAssignment(@Param('id') id: string, @Request() req: any) {
    await this.assertTeacherOwnsAssignment(req.user, id);
    const assignment = await this.subjectsService.findOneAssignment(id);
    const [scoped] = await this.filterTeacherAssignmentRosters(req.user, [assignment]);
    return scoped;
  }

  @Patch('assignments/:id')
  @ApiOperation({ summary: 'Actualizar asignación de asignatura' })
  @ApiResponse({ status: 200, description: 'Asignación actualizada exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignación no encontrada' })
  @Roles(UserRole.ADMIN)
  updateAssignment(@Param('id') id: string, @Body() updateAssignmentDto: UpdateSubjectAssignmentDto) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'La edición directa de asignaciones se ha retirado. Use el flujo con control de versión de Organización académica.',
    );
  }

  @Delete('assignments/:id')
  @ApiOperation({ summary: 'Eliminar asignación de asignatura' })
  @ApiResponse({ status: 200, description: 'Asignación eliminada exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignación no encontrada' })
  @Roles(UserRole.ADMIN)
  removeAssignment(@Param('id') id: string) {
    return this.retiredAcademicWriter(
      '/admin/academic-organization',
      'Las asignaciones con datos académicos no se eliminan. Finalice o archive el grupo desde Organización académica.',
    );
  }

  // === ENDPOINTS FOR EVALUATIONS INTEGRATION ===

  @Get('student/:studentId')
  @ApiOperation({ summary: 'Obtener asignaturas de un estudiante' })
  @ApiResponse({ status: 200, description: 'Asignaturas del estudiante obtenidas exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async findSubjectsByStudent(@Param('studentId') studentId: string, @Request() req: any) {
    await this.assertStudentAccess(req.user, studentId);
    const subjects = await this.subjectsService.findSubjectsByStudent(studentId);
    if (req.user?.role !== UserRole.TEACHER) return subjects;
    const allowedSubjectIds = new Set(
      await this.teacherAccess.getAccessibleSubjectIds(this.userId(req.user)),
    );
    return subjects.filter((subject) => allowedSubjectIds.has(subject.id));
  }

  @Get('teacher/:teacherId')
  @ApiOperation({ summary: 'Obtener asignaturas que imparte un profesor' })
  @ApiResponse({ status: 200, description: 'Asignaturas del profesor obtenidas exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findSubjectsByTeacher(@Param('teacherId') teacherId: string, @Request() req: any) {
    if (req.user?.role === UserRole.TEACHER) {
      const actorTeacherId = await this.teacherId(req.user);
      if (!actorTeacherId || teacherId !== actorTeacherId) {
        throw new ForbiddenException('No tienes acceso a este profesor');
      }
    }
    return this.subjectsService.findSubjectsByTeacher(teacherId);
  }

  @Get('teacher/:teacherId/group/:groupId')
  @ApiOperation({ summary: 'Obtener asignaturas que un profesor imparte a un grupo específico' })
  @ApiResponse({ status: 200, description: 'Asignaturas obtenidas exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findSubjectsByTeacherAndGroup(
    @Param('teacherId') teacherId: string,
    @Param('groupId') groupId: string,
    @Request() req: any,
  ) {
    if (req.user?.role === UserRole.TEACHER) {
      const actorTeacherId = await this.teacherId(req.user);
      if (!actorTeacherId || teacherId !== actorTeacherId) {
        throw new ForbiddenException('No tienes acceso a este profesor');
      }
    }
    await this.assertTeacherOwnsGroup(req.user, groupId);
    return this.subjectsService.findSubjectsByTeacherAndGroup(teacherId, groupId);
  }

  @Get('assignment-details')
  @ApiOperation({ summary: 'Obtener detalles de asignación específica' })
  @ApiResponse({ status: 200, description: 'Detalles de asignación obtenidos exitosamente' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async findAssignmentDetails(
    @Query('teacherId') teacherId: string,
    @Query('subjectId') subjectId: string,
    @Query('classGroupId') classGroupId: string,
    @Request() req: any,
  ) {
    if (req.user?.role === UserRole.TEACHER) {
      const actorTeacherId = await this.teacherId(req.user);
      if (!actorTeacherId || teacherId !== actorTeacherId) {
        throw new ForbiddenException('No tienes acceso a este profesor');
      }
    }
    await this.assertTeacherOwnsGroup(req.user, classGroupId);
    return this.subjectsService.findAssignmentDetails(teacherId, subjectId, classGroupId);
  }

  @Get('can-evaluate')
  @ApiOperation({ summary: 'Verificar si un profesor puede evaluar una asignatura para un estudiante' })
  @ApiResponse({ status: 200, description: 'Verificación completada' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async canTeacherEvaluateSubject(
    @Query('teacherId') teacherId: string,
    @Query('subjectId') subjectId: string,
    @Query('studentId') studentId: string,
    @Request() req: any,
  ) {
    if (req.user?.role === UserRole.TEACHER) {
      const actorTeacherId = await this.teacherId(req.user);
      if (!actorTeacherId || teacherId !== actorTeacherId) {
        throw new ForbiddenException('No tienes acceso a este profesor');
      }
    }
    await this.assertStudentAccess(req.user, studentId);
    return this.subjectsService.canTeacherEvaluateSubject(teacherId, subjectId, studentId);
  }

  // Keep this catch-all route last so it cannot shadow static GET routes such as
  // /assignment-details and /can-evaluate.
  @Get(':id')
  @ApiOperation({ summary: 'Obtener asignatura por ID' })
  @ApiResponse({ status: 200, description: 'Asignatura obtenida exitosamente' })
  @ApiResponse({ status: 404, description: 'Asignatura no encontrada' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async findOneSubject(@Param('id') id: string, @Request() req: any) {
    if (req.user?.role !== UserRole.ADMIN) {
      const allowed = (await this.subjectsForUser(req.user)).some((subject) => subject.id === id);
      if (!allowed) throw new ForbiddenException('No tienes acceso a esta asignatura');
    }
    return this.subjectsService.findOneSubject(id);
  }
}
