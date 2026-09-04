import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { ClassGroup } from '../students/entities/class-group.entity';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { Course } from '../students/entities/course.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { CreateClassGroupDto } from './dto/create-class-group.dto';
import { UpdateClassGroupDto } from './dto/update-class-group.dto';
import { AssignStudentsDto } from './dto/assign-students.dto';

@Injectable()
export class ClassGroupsService {
  constructor(
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(Teacher)
    private readonly teacherRepository: Repository<Teacher>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    @InjectRepository(AcademicYear)
    private readonly academicYearRepository: Repository<AcademicYear>,
  ) {}

  /**
   * Operational group views must never expose inactive people. Their links are
   * retained in the database for academic history, but they are omitted from
   * current selectors and rosters.
   */
  private withActivePeopleOnly(group: ClassGroup): ClassGroup {
    return {
      ...group,
      tutor: group.tutor?.user?.isActive === true ? group.tutor : null,
      students: (group.students || []).filter(
        student => student.user?.isActive === true,
      ),
    } as ClassGroup;
  }

  async findAll(currentOnly = false): Promise<ClassGroup[]> {
    const classGroups = await this.classGroupRepository.find({
      ...(currentOnly
        ? { where: { academicYear: { isCurrent: true, isArchived: false } } }
        : {}),
      relations: [
        'academicYear',
        'courses',
        'courses.cycle',
        'courses.cycle.educationalLevel',
        'tutor',
        'tutor.user',
        'tutor.user.profile',
        'students',
        'students.user',
        'students.user.profile',
      ],
      order: {
        academicYear: { startDate: 'DESC' },
        section: 'ASC',
      },
    });
    return classGroups.map(group => this.withActivePeopleOnly(group));
  }

  private async _findOneRaw(id: string): Promise<ClassGroup> {
    const classGroup = await this.classGroupRepository
      .createQueryBuilder('classGroup')
      .leftJoinAndSelect('classGroup.academicYear', 'academicYear')
      .leftJoinAndSelect('classGroup.courses', 'courses')
      .leftJoinAndSelect('courses.cycle', 'cycle')
      .leftJoinAndSelect('cycle.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('classGroup.tutor', 'tutor')
      .leftJoinAndSelect('tutor.user', 'tutorUser')
      .leftJoinAndSelect('tutorUser.profile', 'tutorProfile')
      .leftJoinAndSelect('classGroup.students', 'students')
      .leftJoinAndSelect('students.user', 'studentUser')
      .leftJoinAndSelect('studentUser.profile', 'studentProfile')
      .where('classGroup.id = :id', { id })
      .cache(false)
      .getOne();

    if (!classGroup) {
      throw new NotFoundException(`Grupo de clase con ID ${id} no encontrado`);
    }

    return classGroup;
  }

  async findOne(id: string): Promise<ClassGroup> {
    return this.withActivePeopleOnly(await this._findOneRaw(id));
  }

  async findByAcademicYear(academicYearId: string): Promise<ClassGroup[]> {
    const classGroups = await this.classGroupRepository.find({
      where: { academicYear: { id: academicYearId } },
      relations: [
        'academicYear',
        'courses',
        'courses.cycle',
        'courses.cycle.educationalLevel',
        'tutor',
        'tutor.user',
        'tutor.user.profile',
        'students',
        'students.user',
        'students.user.profile',
      ],
      order: {
        section: 'ASC',
      },
    });
    return classGroups.map(group => this.withActivePeopleOnly(group));
  }

  async findByCourse(courseId: string, currentOnly = false): Promise<ClassGroup[]> {
    const classGroups = await this.classGroupRepository.find({
      where: {
        courses: { id: courseId },
        ...(currentOnly
          ? { academicYear: { isCurrent: true, isArchived: false } }
          : {}),
      },
      relations: [
        'academicYear',
        'courses',
        'tutor',
        'tutor.user',
        'tutor.user.profile',
        'students',
        'students.user',
        'students.user.profile',
      ],
      order: {
        academicYear: { startDate: 'DESC' },
        section: 'ASC',
      },
    });
    return classGroups.map(group => this.withActivePeopleOnly(group));
  }

  async findByTutor(tutorId: string, currentOnly = false): Promise<ClassGroup[]> {
    const classGroups = await this.classGroupRepository.find({
      where: {
        tutor: { id: tutorId },
        ...(currentOnly
          ? { academicYear: { isCurrent: true, isArchived: false } }
          : {}),
      },
      relations: [
        'academicYear',
        'courses',
        'courses.cycle',
        'courses.cycle.educationalLevel',
        'students',
        'students.user',
        'students.user.profile',
      ],
      order: {
        academicYear: { startDate: 'DESC' },
      },
    });
    return classGroups.map(group => this.withActivePeopleOnly(group));
  }

  async findByTeacherUserId(userId: string): Promise<ClassGroup[]> {
    const queryBuilder = this.classGroupRepository
      .createQueryBuilder('classGroup')
      .leftJoinAndSelect('classGroup.academicYear', 'academicYear')
      .leftJoinAndSelect('classGroup.courses', 'courses')
      .leftJoinAndSelect('courses.cycle', 'cycle')
      .leftJoinAndSelect('cycle.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('classGroup.tutor', 'tutor')
      .leftJoinAndSelect('tutor.user', 'tutorUser')
      .leftJoinAndSelect('tutorUser.profile', 'tutorProfile')
      .leftJoinAndSelect('classGroup.students', 'students')
      .leftJoinAndSelect('students.user', 'studentUser')
      .leftJoinAndSelect('studentUser.profile', 'studentProfile')
      .where('tutorUser.id = :userId', { userId })
      .orderBy('academicYear.startDate', 'DESC')
      .addOrderBy('classGroup.section', 'ASC');

    const result = await queryBuilder.getMany();
    return result.map(group => this.withActivePeopleOnly(group));
  }

  async create(createClassGroupDto: CreateClassGroupDto): Promise<ClassGroup> {
    const { academicYearId, courseIds, tutorId, studentIds, ...classGroupData } = createClassGroupDto;

    // Verificar que el año académico existe
    const academicYear = await this.academicYearRepository.findOne({
      where: { id: academicYearId },
    });
    if (!academicYear) {
      throw new NotFoundException(`Año académico con ID ${academicYearId} no encontrado`);
    }

    // Verificar que los cursos existen
    const courses = await this.courseRepository.find({
      where: { id: In(courseIds) },
      relations: ['cycle', 'cycle.educationalLevel'],
    });
    if (courses.length !== courseIds.length) {
      throw new NotFoundException(`Uno o más cursos no fueron encontrados`);
    }

    // Verificar si ya existe un grupo con el mismo nombre en el mismo año académico
    const existingClassGroup = await this.classGroupRepository.findOne({
      where: {
        name: classGroupData.name,
        academicYear: { id: academicYearId },
      },
    });
    if (existingClassGroup) {
      throw new ConflictException(
        `Ya existe un grupo de clase con el nombre "${classGroupData.name}" en el año académico ${academicYear.name}`,
      );
    }

    // Verificar que el tutor existe (si se proporciona)
    let tutor: Teacher | undefined;
    if (tutorId) {
      tutor = await this.teacherRepository.findOne({
        where: { id: tutorId, user: { isActive: true } },
        relations: ['user', 'user.profile'],
      });
      if (!tutor) {
        throw new NotFoundException(`Profesor con ID ${tutorId} no encontrado`);
      }
    }

    // Verificar que los estudiantes existen (si se proporcionan)
    let students: Student[] = [];
    if (studentIds && studentIds.length > 0) {
      students = await this.studentRepository.find({
        where: { id: In(studentIds), user: { isActive: true } },
        relations: ['user', 'user.profile'],
      });
      if (students.length !== studentIds.length) {
        const foundIds = students.map(s => s.id);
        const missingIds = studentIds.filter(id => !foundIds.includes(id));
        throw new NotFoundException(
          `Estudiantes con IDs ${missingIds.join(', ')} no encontrados`,
        );
      }
    }

    // Crear el grupo de clase
    const classGroup = this.classGroupRepository.create({
      ...classGroupData,
      academicYear,
      courses,
      tutor,
      students,
    });

    return this.classGroupRepository.save(classGroup);
  }

  async update(id: string, updateClassGroupDto: UpdateClassGroupDto): Promise<ClassGroup> {
    const classGroup = await this._findOneRaw(id);
    const { academicYearId, courseIds, tutorId, studentIds, ...updateData } = updateClassGroupDto;

    // Actualizar año académico si se proporciona
    if (academicYearId) {
      const academicYear = await this.academicYearRepository.findOne({
        where: { id: academicYearId },
      });
      if (!academicYear) {
        throw new NotFoundException(`Año académico con ID ${academicYearId} no encontrado`);
      }
      classGroup.academicYear = academicYear;
    }

    // Actualizar cursos si se proporcionan
    if (courseIds) {
      const courses = await this.courseRepository.find({
        where: { id: In(courseIds) },
        relations: ['cycle', 'cycle.educationalLevel'],
      });
      if (courses.length !== courseIds.length) {
        throw new NotFoundException(`Uno o más cursos no fueron encontrados`);
      }
      classGroup.courses = courses;
    }

    // Actualizar tutor si se proporciona
    if (tutorId) {
      const tutor = await this.teacherRepository.findOne({
        where: { id: tutorId, user: { isActive: true } },
        relations: ['user', 'user.profile'],
      });
      if (!tutor) {
        throw new NotFoundException(`Profesor con ID ${tutorId} no encontrado`);
      }
      classGroup.tutor = tutor;
    }

    // Actualizar estudiantes si se proporcionan (vía SQL directo para evitar
    // problemas de sincronización de la relación M:N en TypeORM)
    if (studentIds !== undefined) {
      if (studentIds.length > 0) {
        const validStudentIds = studentIds.filter(
          id => id && typeof id === 'string' && id.trim() !== '',
        );
        if (validStudentIds.length === 0) {
          classGroup.students = [];
        } else {
          const studentCount = await this.studentRepository.count({
            where: { id: In(validStudentIds), user: { isActive: true } },
          });
          if (studentCount !== validStudentIds.length) {
            const existingStudents = await this.studentRepository.find({
              where: { id: In(validStudentIds), user: { isActive: true } },
              select: ['id'],
            });
            const foundIds = existingStudents.map(s => s.id);
            const missingIds = validStudentIds.filter(id => !foundIds.includes(id));
            console.error(`❌ [ClassGroupsService] Missing student IDs:`, missingIds);
            throw new NotFoundException(
              `Estudiantes con IDs ${missingIds.join(', ')} no encontrados en la base de datos`,
            );
          }

          await this.classGroupRepository.manager.transaction(async transactionalEntityManager => {
            await transactionalEntityManager.query(
              `DELETE FROM class_students WHERE "classId" = $1`,
              [id],
            );
            if (validStudentIds.length > 0) {
              const values = validStudentIds
                .map((_studentId, index) => `($${index * 2 + 1}, $${index * 2 + 2})`)
                .join(', ');
              const params = validStudentIds.flatMap(studentId => [id, studentId]);
              await transactionalEntityManager.query(
                `INSERT INTO class_students ("classId", "studentId") VALUES ${values}`,
                params,
              );
            }
          });

          return this.findOne(id);
        }
      } else {
        classGroup.students = [];
      }
    }

    // Aplicar otros cambios
    Object.assign(classGroup, updateData);

    try {
      const result = await this.classGroupRepository.save(classGroup);
      return result;
    } catch (error) {
      console.error(`❌ [ClassGroupsService] Error saving class group:`, error.message);
      console.error(`❌ [ClassGroupsService] Error details:`, error);
      throw error;
    }
  }

  async assignStudents(id: string, assignStudentsDto: AssignStudentsDto): Promise<ClassGroup> {
    const classGroup = await this._findOneRaw(id);
    const { studentIds } = assignStudentsDto;

    const students = await this.studentRepository.find({
      where: { id: In(studentIds), user: { isActive: true } },
      relations: ['user', 'user.profile'],
    });

    if (students.length !== studentIds.length) {
      const foundIds = students.map(s => s.id);
      const missingIds = studentIds.filter(id => !foundIds.includes(id));
      throw new NotFoundException(
        `Estudiantes con IDs ${missingIds.join(', ')} no encontrados`,
      );
    }

    // Añadir estudiantes que no estén ya asignados
    const currentStudentIds = classGroup.students.map(s => s.id);
    const newStudents = students.filter(s => !currentStudentIds.includes(s.id));

    classGroup.students = [...classGroup.students, ...newStudents];

    return this.classGroupRepository.save(classGroup);
  }

  async removeStudent(id: string, studentId: string): Promise<ClassGroup> {
    const classGroup = await this._findOneRaw(id);

    classGroup.students = classGroup.students.filter(s => s.id !== studentId);

    return this.classGroupRepository.save(classGroup);
  }

  async assignTutor(id: string, tutorId: string): Promise<ClassGroup> {
    const classGroup = await this._findOneRaw(id);

    const tutor = await this.teacherRepository.findOne({
      where: { id: tutorId, user: { isActive: true } },
      relations: ['user', 'user.profile'],
    });

    if (!tutor) {
      throw new NotFoundException(`Profesor con ID ${tutorId} no encontrado`);
    }

    classGroup.tutor = tutor;

    return this.classGroupRepository.save(classGroup);
  }

  async removeTutor(id: string): Promise<ClassGroup> {
    const classGroup = await this._findOneRaw(id);

    classGroup.tutor = null;

    return this.classGroupRepository.save(classGroup);
  }

  async remove(id: string): Promise<void> {
    const classGroup = await this._findOneRaw(id);

    try {
      // Clear many-to-many relationships before deletion
      classGroup.students = [];
      classGroup.courses = [];
      classGroup.tutor = null;

      // Save to clear relationships in join tables
      await this.classGroupRepository.save(classGroup);

      // Now safely remove the class group
      await this.classGroupRepository.remove(classGroup);
    } catch (error) {
      // If there are still foreign key constraints, provide a helpful error message
      if (error.code === '23503') {
        throw new BadRequestException(
          'No se puede eliminar el grupo de clase porque tiene actividades, mensajes, notificaciones o asignaciones asociadas. Elimine primero estos elementos relacionados.'
        );
      }
      throw error;
    }
  }

  async getAvailableStudents(courseId?: string): Promise<Student[]> {
    const queryBuilder = this.studentRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.course', 'course')
      .leftJoinAndSelect('student.classGroups', 'classGroups')
      .where('user.isActive = :isActive', { isActive: true });

    if (courseId) {
      queryBuilder.andWhere('course.id = :courseId', { courseId });
    }

    return queryBuilder.getMany();
  }

  async getAvailableTeachers(): Promise<Teacher[]> {
    return this.teacherRepository.find({
      relations: ['user', 'user.profile'],
      where: { user: { isActive: true } },
    });
  }

  async getAvailableCourses(): Promise<Course[]> {
    const query = this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.cycle', 'cycle')
      .leftJoinAndSelect('cycle.educationalLevel', 'educationalLevel')
      // This is a raw SQL CASE expression. PostgreSQL folds an unquoted
      // `educationalLevel` identifier to lowercase, while TypeORM created the
      // join alias with a capital L. Quote both alias and column explicitly so
      // the course selector works in production.
      .orderBy(`CASE "educationalLevel"."code"
                 WHEN 'INFANTIL' THEN 1
                 WHEN 'PRIMARIA' THEN 2
                 WHEN 'SECUNDARIA' THEN 3
                 ELSE 4 END`, 'ASC')
      .addOrderBy('cycle.order', 'ASC')
      .addOrderBy('course.order', 'ASC');

    const result = await query.getMany();
    return result;
  }

  async findTeacherClasses(teacherId: string): Promise<ClassGroup[]> {
    // Get classes where teacher is tutor
    const tutoredClasses = await this.classGroupRepository.find({
      where: { tutor: { id: teacherId } },
      relations: [
        'academicYear',
        'courses',
        'courses.cycle',
        'courses.cycle.educationalLevel',
        'tutor',
        'tutor.user',
        'tutor.user.profile',
      ],
    });

    // Get classes where teacher has subject assignments
    const assignmentClasses = await this.classGroupRepository
      .createQueryBuilder('classGroup')
      .leftJoinAndSelect('classGroup.academicYear', 'academicYear')
      .leftJoinAndSelect('classGroup.courses', 'courses')
      .leftJoinAndSelect('courses.cycle', 'cycle')
      .leftJoinAndSelect('cycle.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('classGroup.tutor', 'tutor')
      .leftJoinAndSelect('tutor.user', 'tutorUser')
      .leftJoinAndSelect('tutorUser.profile', 'tutorProfile')
      .innerJoin('subject_assignments', 'sa', 'sa."classGroupId" = classGroup.id')
      .where('sa."teacherId" = :teacherId', { teacherId })
      .getMany();

    // Combine and deduplicate classes
    const allClassesMap = new Map<string, ClassGroup>();

    [...tutoredClasses, ...assignmentClasses].forEach(classGroup => {
      allClassesMap.set(classGroup.id, classGroup);
    });

    return Array.from(allClassesMap.values()).sort((a, b) => {
      // Ordenar por nivel educativo primero
      const aLevel = a.courses[0]?.cycle?.educationalLevel?.code || '';
      const bLevel = b.courses[0]?.cycle?.educationalLevel?.code || '';

      // Orden específico de niveles educativos
      const levelOrder = { 'INFANTIL': 1, 'PRIMARIA': 2, 'SECUNDARIA': 3 };
      const aOrder = levelOrder[aLevel] || 999;
      const bOrder = levelOrder[bLevel] || 999;

      if (aOrder !== bOrder) {
        return aOrder - bOrder;
      }

      // Si son del mismo nivel, ordenar por nombre del grupo
      return a.name.localeCompare(b.name);
    });
  }

  async findTeacherClassesByUserId(userId: string): Promise<ClassGroup[]> {
    // Primero encontrar el teacher por userId
    const teacher = await this.teacherRepository.findOne({
      where: { user: { id: userId } },
      select: ['id'],
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado para este usuario');
    }

    return this.findTeacherClasses(teacher.id);
  }
}
