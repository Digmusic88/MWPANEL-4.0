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
  ForbiddenException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { ClassGroupsService } from './class-groups.service';
import { CreateClassGroupDto } from './dto/create-class-group.dto';
import { UpdateClassGroupDto } from './dto/update-class-group.dto';
import { AssignStudentsDto } from './dto/assign-students.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { TeacherAccessService } from '../../common/teacher-access/teacher-access.service';
import { FamilyAccessService } from '../../common/family-access/family-access.service';

@ApiTags('Grupos de Clase')
@Controller('class-groups')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class ClassGroupsController {
  constructor(
    private readonly classGroupsService: ClassGroupsService,
    private readonly teacherAccess: TeacherAccessService,
    private readonly familyAccess: FamilyAccessService
  ) {}

  private userId(user: any): string {
    return user?.sub || user?.userId || user?.id;
  }

  /**
   * Aplica alcance por fila y recorta el roster. Alumno y familia nunca
   * reciben perfiles de compañeros; un profesor solo recibe alumnos de su
   * bolsa real.
   */
  private async scopeGroups(
    groups: ClassGroup[],
    user: any
  ): Promise<ClassGroup[]> {
    if (user?.role === UserRole.ADMIN) return groups;

    let allowedGroupIds: Set<string>;
    let allowedStudentIds: Set<string>;

    if (user?.role === UserRole.TEACHER) {
      const userId = this.userId(user);
      const [groupIds, studentIds] = await Promise.all([
        this.teacherAccess.getAccessibleClassGroupIds(userId),
        this.teacherAccess.getAccessibleStudentIds(userId),
      ]);
      allowedGroupIds = new Set(groupIds);
      allowedStudentIds = new Set(studentIds);
    } else if (user?.role === UserRole.STUDENT) {
      const studentId = user?.studentId;
      if (!studentId) return [];
      allowedStudentIds = new Set([studentId]);
      allowedGroupIds = new Set(
        groups
          .filter(group =>
            (group.students || []).some(student => student.id === studentId)
          )
          .map(group => group.id)
      );
    } else if (user?.role === UserRole.FAMILY) {
      const studentIds = await this.familyAccess.getAccessibleStudentIds(
        this.userId(user)
      );
      allowedStudentIds = new Set(studentIds);
      allowedGroupIds = new Set(
        groups
          .filter(group =>
            (group.students || []).some(student =>
              allowedStudentIds.has(student.id)
            )
          )
          .map(group => group.id)
      );
    } else {
      return [];
    }

    return groups
      .filter(group => allowedGroupIds.has(group.id))
      .map(group => ({
        ...group,
        students: (group.students || []).filter(
          student =>
            student.user?.isActive !== false &&
            allowedStudentIds.has(student.id)
        ),
      }));
  }

  private async getFilteredGroups(
    user: any,
    academicYearId?: string,
    courseId?: string,
    tutorId?: string
  ): Promise<ClassGroup[]> {
    let groups: ClassGroup[];
    if (academicYearId) {
      groups = await this.classGroupsService.findByAcademicYear(academicYearId);
    } else if (courseId) {
      groups = await this.classGroupsService.findByCourse(courseId, true);
    } else if (tutorId) {
      groups = await this.classGroupsService.findByTutor(tutorId, true);
    } else {
      groups = await this.classGroupsService.findAll(true);
    }
    return this.scopeGroups(groups, user);
  }

  @Get('my-classes')
  @ApiOperation({ summary: 'Obtener grupos de clase del profesor actual' })
  @ApiResponse({
    status: 200,
    description: 'Lista de grupos de clase del profesor',
  })
  @Roles(UserRole.TEACHER)
  async findMyClasses(@Request() req) {
    return this.getFilteredGroups(req.user);
  }

  @Get()
  @ApiOperation({ summary: 'Obtener todos los grupos de clase' })
  @ApiQuery({
    name: 'academicYearId',
    required: false,
    description: 'Filtrar por año académico',
  })
  @ApiQuery({
    name: 'courseId',
    required: false,
    description: 'Filtrar por curso',
  })
  @ApiQuery({
    name: 'tutorId',
    required: false,
    description: 'Filtrar por tutor',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista de grupos de clase obtenida exitosamente',
  })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async findAll(
    @Request() req,
    @Query('academicYearId') academicYearId?: string,
    @Query('courseId') courseId?: string,
    @Query('tutorId') tutorId?: string
  ) {
    return this.getFilteredGroups(req.user, academicYearId, courseId, tutorId);
  }

  @Get('available-students')
  @ApiOperation({ summary: 'Obtener estudiantes disponibles para asignar' })
  @ApiQuery({
    name: 'courseId',
    required: false,
    description: 'Filtrar por curso',
  })
  @ApiResponse({ status: 200, description: 'Lista de estudiantes disponibles' })
  @Roles(UserRole.ADMIN)
  async getAvailableStudents(@Query('courseId') courseId?: string) {
    return this.classGroupsService.getAvailableStudents(courseId);
  }

  @Get('available-teachers')
  @ApiOperation({
    summary: 'Obtener profesores disponibles para asignar como tutores',
  })
  @ApiResponse({ status: 200, description: 'Lista de profesores disponibles' })
  @Roles(UserRole.ADMIN)
  async getAvailableTeachers() {
    return this.classGroupsService.getAvailableTeachers();
  }

  @Get('available-courses')
  @ApiOperation({ summary: 'Obtener cursos disponibles' })
  @ApiResponse({ status: 200, description: 'Lista de cursos disponibles' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER)
  async getAvailableCourses() {
    return this.classGroupsService.getAvailableCourses();
  }

  @Get('teacher/my-groups')
  @ApiOperation({
    summary:
      'Obtener grupos accesibles del profesor con su responsabilidad de asistencia',
  })
  @ApiResponse({
    status: 200,
    description:
      'Lista de grupos con responsabilidad diaria de asistencia y revisión de solicitudes',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    description: 'Fecha lectiva para calcular quién pasa lista (YYYY-MM-DD)',
  })
  @Roles(UserRole.TEACHER)
  async getMyGroups(@Request() req, @Query('date') date?: string) {
    const userId = this.userId(req.user);
    const [groups, tutoredGroupIds] = await Promise.all([
      this.getFilteredGroups(req.user),
      this.teacherAccess.getTutoredClassGroupIds(userId),
    ]);
    const tutored = new Set(tutoredGroupIds);

    return Promise.all(
      groups.map(async group => {
        const [canEditAttendance, canReviewAttendanceRequests] =
          await Promise.all([
            this.teacherAccess.canTeacherTutorClassGroup(
              userId,
              group.id,
              date
            ),
            this.teacherAccess.canTeacherReviewAttendanceRequestsForGroup(
              userId,
              group.id,
              date
            ),
          ]);
        return {
          ...group,
          isTutoredByMe: tutored.has(group.id),
          attendanceAccess: canEditAttendance ? 'edit' : 'read',
          canEditAttendance,
          canReviewAttendanceRequests,
        };
      })
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un grupo de clase por ID' })
  @ApiResponse({ status: 200, description: 'Grupo de clase encontrado' })
  @ApiResponse({ status: 404, description: 'Grupo de clase no encontrado' })
  @Roles(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.FAMILY)
  async findOne(@Param('id') id: string, @Request() req) {
    const group = await this.classGroupsService.findOne(id);
    const scoped = await this.scopeGroups([group], req.user);
    if (!scoped.length) {
      throw new ForbiddenException('No tienes acceso a este grupo');
    }
    return scoped[0];
  }

  @Post()
  @ApiOperation({ summary: 'Crear un nuevo grupo de clase' })
  @ApiResponse({
    status: 201,
    description: 'Grupo de clase creado exitosamente',
  })
  @ApiResponse({ status: 400, description: 'Datos de entrada inválidos' })
  @ApiResponse({ status: 409, description: 'Grupo de clase ya existe' })
  @Roles(UserRole.ADMIN)
  async create(@Body() createClassGroupDto: CreateClassGroupDto) {
    return this.classGroupsService.create(createClassGroupDto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar un grupo de clase' })
  @ApiResponse({
    status: 200,
    description: 'Grupo de clase actualizado exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Grupo de clase no encontrado' })
  @Roles(UserRole.ADMIN)
  async update(
    @Param('id') id: string,
    @Body() updateClassGroupDto: UpdateClassGroupDto
  ) {
    return this.classGroupsService.update(id, updateClassGroupDto);
  }

  @Post(':id/students')
  @ApiOperation({ summary: 'Asignar estudiantes a un grupo de clase' })
  @ApiResponse({
    status: 200,
    description: 'Estudiantes asignados exitosamente',
  })
  @ApiResponse({
    status: 404,
    description: 'Grupo de clase o estudiantes no encontrados',
  })
  @Roles(UserRole.ADMIN)
  async assignStudents(
    @Param('id') id: string,
    @Body() assignStudentsDto: AssignStudentsDto
  ) {
    return this.classGroupsService.assignStudents(id, assignStudentsDto);
  }

  @Delete(':id/students/:studentId')
  @ApiOperation({ summary: 'Remover un estudiante de un grupo de clase' })
  @ApiResponse({ status: 200, description: 'Estudiante removido exitosamente' })
  @ApiResponse({ status: 404, description: 'Grupo de clase no encontrado' })
  @Roles(UserRole.ADMIN)
  async removeStudent(
    @Param('id') id: string,
    @Param('studentId') studentId: string
  ) {
    return this.classGroupsService.removeStudent(id, studentId);
  }

  @Post(':id/tutor/:tutorId')
  @ApiOperation({ summary: 'Asignar tutor a un grupo de clase' })
  @ApiResponse({ status: 200, description: 'Tutor asignado exitosamente' })
  @ApiResponse({
    status: 404,
    description: 'Grupo de clase o profesor no encontrado',
  })
  @Roles(UserRole.ADMIN)
  async assignTutor(
    @Param('id') id: string,
    @Param('tutorId') tutorId: string
  ) {
    return this.classGroupsService.assignTutor(id, tutorId);
  }

  @Delete(':id/tutor')
  @ApiOperation({ summary: 'Remover tutor de un grupo de clase' })
  @ApiResponse({ status: 200, description: 'Tutor removido exitosamente' })
  @ApiResponse({ status: 404, description: 'Grupo de clase no encontrado' })
  @Roles(UserRole.ADMIN)
  async removeTutor(@Param('id') id: string) {
    return this.classGroupsService.removeTutor(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar un grupo de clase' })
  @ApiResponse({
    status: 200,
    description: 'Grupo de clase eliminado exitosamente',
  })
  @ApiResponse({ status: 404, description: 'Grupo de clase no encontrado' })
  @Roles(UserRole.ADMIN)
  async remove(@Param('id') id: string) {
    return this.classGroupsService.remove(id);
  }
}
