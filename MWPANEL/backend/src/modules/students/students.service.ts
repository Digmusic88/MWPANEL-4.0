import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Student } from './entities/student.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { EducationalLevel } from './entities/educational-level.entity';
import { Subject } from './entities/subject.entity';
import { Task } from '../tasks/entities/task.entity';
import { Activity } from '../activities/entities/activity.entity';
import { Evaluation } from '../evaluations/entities/evaluation.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { AcademicYear } from './entities/academic-year.entity';
import * as bcrypt from 'bcrypt';

@Injectable()
export class StudentsService {
  constructor(
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(UserProfile)
    private userProfileRepository: Repository<UserProfile>,
    @InjectRepository(EducationalLevel)
    private educationalLevelsRepository: Repository<EducationalLevel>,
    @InjectRepository(AcademicYear)
    private academicYearsRepository: Repository<AcademicYear>,
  ) {}

  async findAll(includeInactive: boolean = false): Promise<Student[]> {
    const whereCondition = includeInactive ? {} : { user: { isActive: true } };

    return this.studentsRepository.find({
      relations: ['user', 'user.profile', 'educationalLevel', 'course', 'classGroups'],
      where: whereCondition,
    });
  }

  async findByIds(ids: string[], includeInactive: boolean = false): Promise<Student[]> {
    if (!ids.length) return [];
    const where: any = { id: In(ids) };
    if (!includeInactive) where.user = { isActive: true };
    return this.studentsRepository.find({
      where,
      relations: ['user', 'user.profile', 'educationalLevel', 'course', 'classGroups'],
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<Student> {
    const student = await this.studentsRepository.findOne({
      where: { id },
      relations: ['user', 'user.profile', 'educationalLevel', 'course', 'classGroups'],
    });
    
    if (!student) {
      throw new NotFoundException('Estudiante no encontrado');
    }
    
    return student;
  }

  async findByUserId(userId: string): Promise<Student> {
    const student = await this.studentsRepository.findOne({
      where: { user: { id: userId } },
      relations: [
        'user', 
        'user.profile', 
        'classGroups', 
        'educationalLevel', 
        'course'
      ],
    });
    
    if (!student) {
      throw new NotFoundException('Estudiante no encontrado');
    }
    
    return student;
  }

  async searchByName(searchTerm: string): Promise<Student[]> {
    try {
      // Usar query raw SQL directa para evitar problemas con TypeORM
      const rawResults = await this.studentsRepository.query(`
        SELECT 
          s.id,
          s."enrollmentNumber",
          s."birthDate",
          s."createdAt",
          s."updatedAt",
          u.id as user_id,
          u.email as user_email,
          u."isActive" as user_isActive,
          up.id as profile_id,
          up."firstName" as profile_firstName,
          up."lastName" as profile_lastName,
          up."avatarUrl" as profile_avatarUrl,
          el.id as educational_level_id,
          el.name as educational_level_name,
          c.id as course_id,
          c.name as course_name
        FROM students s
        INNER JOIN users u ON s."userId" = u.id
        INNER JOIN user_profiles up ON u.id = up."userId"
        LEFT JOIN educational_levels el ON s."educationalLevelId" = el.id
        LEFT JOIN courses c ON s."courseId" = c.id
        WHERE (
          LOWER(up."firstName") LIKE LOWER($1) OR 
          LOWER(up."lastName") LIKE LOWER($1) OR 
          LOWER(CONCAT(up."firstName", ' ', up."lastName")) LIKE LOWER($1) OR 
          s."enrollmentNumber" LIKE $1
        ) AND u."isActive" = true
        ORDER BY up."lastName" ASC, up."firstName" ASC
        LIMIT 20
      `, [`%${searchTerm}%`]);
      
      // Convertir resultados raw a objetos Student
      const students = rawResults.map(row => {
        const student = new Student();
        student.id = row.id;
        student.enrollmentNumber = row.enrollmentNumber;
        student.birthDate = row.birthDate;
        student.createdAt = row.createdAt;
        student.updatedAt = row.updatedAt;
        
        // Crear objeto user relacionado
        student.user = {
          id: row.user_id,
          email: row.user_email,
          isActive: row.user_isActive,
          profile: {
            id: row.profile_id,
            firstName: row.profile_firstName,
            lastName: row.profile_lastName,
            avatarUrl: row.profile_avatarUrl,
          }
        } as any;
        
        // Crear objetos relacionados si existen
        if (row.educational_level_id) {
          student.educationalLevel = {
            id: row.educational_level_id,
            name: row.educational_level_name
          } as any;
        }
        
        if (row.course_id) {
          student.course = {
            id: row.course_id,
            name: row.course_name
          } as any;
        }
        
        return student;
      });
      
      return students;
      
    } catch (error) {
      throw error;
    }
  }

  /**
   * Obtener estudiantes asignados a un profesor específico
   */
  async findStudentsByTeacher(teacherId: string): Promise<Student[]> {
    // Obtener estudiantes a través de las asignaciones de materias (subject_assignments)
    const students = await this.studentsRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('student.course', 'course')
      .leftJoinAndSelect('student.classGroups', 'classGroups')
      .leftJoin('subject_assignments', 'sa', 'sa."classGroupId" = "classGroups".id')
      .leftJoin('teachers', 'teacher', 'teacher.id = sa."teacherId"')
      .where('teacher."userId" = :teacherId', { teacherId })
      .andWhere('user.isActive = :isActive', { isActive: true })
      .distinctOn(['student.id'])
      .orderBy('student.id')
      .addOrderBy('profile.lastName', 'ASC')
      .addOrderBy('profile.firstName', 'ASC')
      .getMany();

    return students;
  }

  /**
   * Conjunto de alumnos accesibles para un profesor (RGPD):
   * unión de los grupos donde es TUTOR y los grupos donde imparte una ASIGNATURA.
   * @param userId User.id del profesor autenticado (req.user.id === req.user.userId)
   */
  async findAccessibleStudentsByUserId(userId: string): Promise<Student[]> {
    return this.studentsRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('student.course', 'course')
      .leftJoinAndSelect('student.classGroups', 'classGroups')
      .leftJoin('subject_assignments', 'sa', 'sa."classGroupId" = "classGroups".id')
      .leftJoin('teachers', 'subjectTeacher', '"subjectTeacher".id = sa."teacherId"')
      .leftJoin('teachers', 'tutorTeacher', '"tutorTeacher".id = "classGroups"."tutorId"')
      .where('user.isActive = :isActive', { isActive: true })
      .andWhere(
        '("subjectTeacher"."userId" = :userId OR "tutorTeacher"."userId" = :userId)',
        { userId },
      )
      .distinctOn(['student.id'])
      .orderBy('student.id')
      .addOrderBy('profile.lastName', 'ASC')
      .addOrderBy('profile.firstName', 'ASC')
      .getMany();
  }

  /**
   * Indica si un profesor puede acceder a la ficha de un alumno concreto.
   * Reutiliza el criterio de findAccessibleStudentsByUserId (tutoría ∪ asignatura).
   */
  async canTeacherAccessStudent(userId: string, studentId: string): Promise<boolean> {
    const count = await this.studentsRepository
      .createQueryBuilder('student')
      .leftJoin('student.classGroups', 'classGroups')
      .leftJoin('subject_assignments', 'sa', 'sa."classGroupId" = "classGroups".id')
      .leftJoin('teachers', 'subjectTeacher', '"subjectTeacher".id = sa."teacherId"')
      .leftJoin('teachers', 'tutorTeacher', '"tutorTeacher".id = "classGroups"."tutorId"')
      .where('student.id = :studentId', { studentId })
      .andWhere(
        '("subjectTeacher"."userId" = :userId OR "tutorTeacher"."userId" = :userId)',
        { userId },
      )
      .getCount();

    return count > 0;
  }

  async create(createStudentDto: any): Promise<Student> {
    const { email, password, firstName, lastName, phone, dni, enrollmentNumber, birthDate, educationalLevelId } = createStudentDto;

    // Check if email already exists
    const existingUser = await this.usersRepository.findOne({ where: { email } });
    if (existingUser) {
      throw new ConflictException('El email ya está en uso');
    }

    // Check if enrollment number already exists
    const existingStudent = await this.studentsRepository.findOne({ where: { enrollmentNumber } });
    if (existingStudent) {
      throw new ConflictException('El número de matrícula ya está en uso');
    }

    // Validate educational level if provided
    let educationalLevel = null;
    if (educationalLevelId) {
      educationalLevel = await this.educationalLevelsRepository.findOne({ where: { id: educationalLevelId } });
      if (!educationalLevel) {
        throw new NotFoundException('Nivel educativo no encontrado');
      }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = this.usersRepository.create({
      email,
      passwordHash: hashedPassword,
      role: UserRole.STUDENT,
      isActive: true,
    });
    const savedUser = await this.usersRepository.save(user);

    // Create user profile
    const profile = this.userProfileRepository.create({
      firstName,
      lastName,
      phone,
      dni,
      dateOfBirth: birthDate ? new Date(birthDate) : null,
      user: savedUser,
    });
    await this.userProfileRepository.save(profile);

    // Create student
    const student = this.studentsRepository.create({
      user: savedUser,
      enrollmentNumber,
      // Missing biographical data must stay missing. Using today's date here
      // fabricated an age for every student created without a known DOB.
      birthDate: birthDate ? new Date(birthDate) : null,
      educationalLevel,
    });

    return this.studentsRepository.save(student);
  }

  async update(id: string, updateStudentDto: any): Promise<Student> {
    const student = await this.findOne(id);
    
    const { email, firstName, lastName, phone, dni, enrollmentNumber, newPassword, educationalLevelId, birthDate } = updateStudentDto;
    
    // Update user email if provided
    if (email && email !== student.user.email) {
      const existingUser = await this.usersRepository.findOne({ where: { email } });
      if (existingUser) {
        throw new ConflictException('El email ya está en uso');
      }
      student.user.email = email;
      await this.usersRepository.save(student.user);
    }

    // Handle password change if newPassword is provided
    if (newPassword) {
      student.user.password = newPassword;
      await this.usersRepository.save(student.user);
    }

    // Update profile
    if (firstName) student.user.profile.firstName = firstName;
    if (lastName) student.user.profile.lastName = lastName;
    if (phone !== undefined) student.user.profile.phone = phone;
    if (dni !== undefined) student.user.profile.dni = dni;
    await this.userProfileRepository.save(student.user.profile);

    // Update student data
    if (enrollmentNumber && enrollmentNumber !== student.enrollmentNumber) {
      const existingStudent = await this.studentsRepository.findOne({ where: { enrollmentNumber } });
      if (existingStudent && existingStudent.id !== id) {
        throw new ConflictException('El número de matrícula ya está en uso');
      }
      student.enrollmentNumber = enrollmentNumber;
    }

    // Update educational level if provided
    if (educationalLevelId !== undefined) {
      if (educationalLevelId === null) {
        student.educationalLevel = null;
      } else {
        const educationalLevel = await this.educationalLevelsRepository.findOne({ where: { id: educationalLevelId } });
        if (!educationalLevel) {
          throw new NotFoundException('Nivel educativo no encontrado');
        }
        student.educationalLevel = educationalLevel;
      }
    }

    // Update birth date if provided - Update both student.birthDate AND user.profile.dateOfBirth
    if (birthDate !== undefined) {
      const newBirthDate = birthDate ? new Date(birthDate) : null;
      
      // Update student.birthDate
      student.birthDate = newBirthDate;
      
      // Also update user.profile.dateOfBirth to keep them in sync
      if (student.user?.profile) {
        student.user.profile.dateOfBirth = newBirthDate;
        await this.userProfileRepository.save(student.user.profile);
      }
    }

    const savedStudent = await this.studentsRepository.save(student);
    return savedStudent;
  }

  async changePassword(userId: string, changePasswordDto: any): Promise<{ message: string }> {
    const { currentPassword, newPassword } = changePasswordDto;
    
    // Find student by userId
    const student = await this.findByUserId(userId);
    
    // Verify current password
    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, student.user.passwordHash);
    if (!isCurrentPasswordValid) {
      throw new ConflictException('La contraseña actual es incorrecta');
    }
    
    // Update password using entity virtual field
    student.user.password = newPassword;
    await this.usersRepository.save(student.user);
    
    return { message: 'Contraseña actualizada exitosamente' };
  }

  async findByEducationalStages(stages: string[]): Promise<Student[]> {
    const queryBuilder = this.studentsRepository
      .createQueryBuilder('student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('student.course', 'course')
      .leftJoinAndSelect('student.classGroups', 'classGroups')
      .where('educationalLevel.name IN (:...stages)', { stages });

    return queryBuilder.getMany();
  }

  async updatePhoto(id: string, photoUrl: string): Promise<Student> {
    const student = await this.findOne(id);
    
    // Update the user profile's avatarUrl instead of student.photoUrl
    if (student.user?.profile) {
      student.user.profile.avatarUrl = photoUrl;
      await this.userProfileRepository.save(student.user.profile);
    } else {
      console.warn(`⚠️ No user profile found for student ${id}`);
    }
    
    return student;
  }

  async removePhoto(id: string): Promise<Student> {
    const student = await this.findOne(id);
    
    // Remove the photo by setting avatarUrl to null
    if (student.user?.profile) {
      student.user.profile.avatarUrl = null;
      await this.userProfileRepository.save(student.user.profile);
    } else {
      console.warn(`⚠️ No user profile found for student ${id}`);
    }
    
    return student;
  }

  async remove(id: string): Promise<void> {
    const student = await this.findOne(id);

    // Si el estudiante ya está inactivo, intentar hard delete (eliminación permanente)
    if (!student.user.isActive) {
      try {
        // Hard delete: eliminar el estudiante y su usuario de la base de datos
        await this.studentsRepository.remove(student);
        await this.usersRepository.remove(student.user);
        return;
      } catch (error) {
        // Si falla por foreign key constraint, significa que tiene datos académicos asociados
        if (error.code === '23503') { // PostgreSQL foreign key violation
          throw new ConflictException(
            'No se puede eliminar permanentemente este estudiante porque tiene datos académicos asociados ' +
            '(evaluaciones, tareas entregadas, etc.). El estudiante permanecerá desactivado.'
          );
        }
        throw error;
      }
    }

    // Si el estudiante está activo, hacer soft delete (desactivar)
    student.user.isActive = false;
    await this.usersRepository.save(student.user);
  }

  /**
   * Desactiva un estudiante y todas sus familias asociadas
   * Esto incluye desactivar al estudiante y a todos los contactos (padre/madre) de sus familias
   */
  async deactivateStudentAndFamilies(id: string): Promise<{
    student: Student;
    deactivatedFamilies: number;
    deactivatedFamilyContacts: number;
  }> {
    const student = await this.findOne(id);

    if (!student.user.isActive) {
      throw new ConflictException('El estudiante ya está desactivado');
    }

    // Buscar todas las familias asociadas a este estudiante
    const familyStudents = await this.studentsRepository.query(`
      SELECT DISTINCT fs."familyId"
      FROM family_students fs
      WHERE fs."studentId" = $1
    `, [id]);

    let deactivatedFamilies = 0;
    let deactivatedFamilyContacts = 0;

    // Desactivar todas las familias asociadas
    for (const fs of familyStudents) {
      const familyId = fs.familyId;

      // Obtener la familia con sus contactos
      const family = await this.studentsRepository.query(`
        SELECT
          f.id,
          f."primaryContactId",
          f."secondaryContactId"
        FROM families f
        WHERE f.id = $1
      `, [familyId]);

      if (family && family.length > 0) {
        const { primaryContactId, secondaryContactId } = family[0];

        // Desactivar contacto primario
        if (primaryContactId) {
          await this.usersRepository.update(
            { id: primaryContactId },
            { isActive: false }
          );
          deactivatedFamilyContacts++;
        }

        // Desactivar contacto secundario si existe
        if (secondaryContactId) {
          await this.usersRepository.update(
            { id: secondaryContactId },
            { isActive: false }
          );
          deactivatedFamilyContacts++;
        }

        deactivatedFamilies++;
      }
    }

    // Desactivar el estudiante
    student.user.isActive = false;
    await this.usersRepository.save(student.user);

    return {
      student,
      deactivatedFamilies,
      deactivatedFamilyContacts
    };
  }

  /**
   * Reactivar un estudiante y todas sus familias asociadas
   */
  async reactivateStudentAndFamilies(id: string): Promise<{
    student: Student;
    reactivatedFamilies: number;
    reactivatedFamilyContacts: number;
  }> {
    const student = await this.findOne(id);

    if (student.user.isActive) {
      throw new ConflictException('El estudiante ya está activo');
    }

    // Buscar todas las familias asociadas a este estudiante
    const familyStudents = await this.studentsRepository.query(`
      SELECT DISTINCT fs."familyId"
      FROM family_students fs
      WHERE fs."studentId" = $1
    `, [id]);

    let reactivatedFamilies = 0;
    let reactivatedFamilyContacts = 0;

    // Reactivar todas las familias asociadas
    for (const fs of familyStudents) {
      const familyId = fs.familyId;

      // Obtener la familia con sus contactos
      const family = await this.studentsRepository.query(`
        SELECT
          f.id,
          f."primaryContactId",
          f."secondaryContactId"
        FROM families f
        WHERE f.id = $1
      `, [familyId]);

      if (family && family.length > 0) {
        const { primaryContactId, secondaryContactId } = family[0];

        // Reactivar contacto primario
        if (primaryContactId) {
          await this.usersRepository.update(
            { id: primaryContactId },
            { isActive: true }
          );
          reactivatedFamilyContacts++;
        }

        // Reactivar contacto secundario si existe
        if (secondaryContactId) {
          await this.usersRepository.update(
            { id: secondaryContactId },
            { isActive: true }
          );
          reactivatedFamilyContacts++;
        }

        reactivatedFamilies++;
      }
    }

    // Reactivar el estudiante
    student.user.isActive = true;
    await this.usersRepository.save(student.user);

    return {
      student,
      reactivatedFamilies: reactivatedFamilies,
      reactivatedFamilyContacts: reactivatedFamilyContacts
    };
  }

  async getStudentStatistics(userId: string): Promise<any> {
    // First, get the student record to find the studentId
    const student = await this.findByUserId(userId);
    if (!student) {
      throw new NotFoundException('Estudiante no encontrado');
    }


    // Get academic information and statistics
    const currentAcademicYear = await this.academicYearsRepository.findOne({
      where: { isCurrent: true, isArchived: false },
      select: ['id', 'name'],
    });
    const academicInfo = currentAcademicYear
      ? await this.getStudentAcademicInfo(student.id, currentAcademicYear.id)
      : { totalSubjects: 0, subjects: [], classGroups: [] };
    const statistics = currentAcademicYear
      ? await this.calculateStudentStatistics(student.id, currentAcademicYear.id)
      : this.emptyStudentStatistics();

    return {
      // Academic Information
      academicInfo: {
        educationalLevel: student.educationalLevel?.name || 'No asignado',
        course: student.course?.name || 'No asignado',
        classGroups: academicInfo.classGroups,
        enrollmentNumber: student.enrollmentNumber,
        academicYear: currentAcademicYear?.name || 'No configurado',
        totalSubjects: academicInfo.totalSubjects,
        subjects: academicInfo.subjects,
      },
      // Statistics
      statistics
    };
  }

  private async getStudentAcademicInfo(studentId: string, academicYearId: string) {
    try {
      const rows = await this.studentsRepository.query(`
        SELECT DISTINCT
          s.id AS "subjectId",
          s.name AS "subjectName",
          s.code AS "subjectCode",
          cg.id AS "classGroupId",
          cg.name AS "classGroupName",
          cg.section AS "classGroupSection"
        FROM subject_group_memberships m
        INNER JOIN subject_assignments sa ON sa.id = m."subjectAssignmentId"
        INNER JOIN subjects s ON s.id = sa."subjectId"
        INNER JOIN class_groups cg ON cg.id = sa."classGroupId"
        WHERE m."studentId" = $1
          AND m."academicYearId" = $2
          AND m.status = 'active'
          AND m."effectiveFrom" <= CURRENT_DATE
          AND (m."effectiveTo" IS NULL OR m."effectiveTo" > CURRENT_DATE)
          AND sa."archivedAt" IS NULL
          AND sa."organizationStatus" IN ('active', 'legacy')
        ORDER BY s.name, cg.name
      `, [studentId, academicYearId]);

      const subjects = Array.from(new Map(rows.map((row: any) => [row.subjectId, {
        id: row.subjectId,
        name: row.subjectName,
        code: row.subjectCode,
      }])).values());
      const classGroups = Array.from(new Map(rows.map((row: any) => [row.classGroupId, {
        id: row.classGroupId,
        name: row.classGroupName,
        section: row.classGroupSection,
      }])).values());

      return {
        totalSubjects: subjects.length,
        subjects,
        classGroups,
      };
    } catch (error) {
      return {
        totalSubjects: 0,
        subjects: [],
        classGroups: [],
      };
    }
  }

  private emptyStudentStatistics() {
    return {
      totalEvaluations: 0,
      attendanceRate: 0,
      attendanceDays: '0/0',
      completedTasks: 0,
      pendingTasks: 0,
      totalTasks: 0,
      taskCompletionRate: 0,
    };
  }

  private async calculateStudentStatistics(studentId: string, academicYearId: string) {
    try {
      // Get evaluations count
      const evaluationsCount = await this.studentsRepository.query(`
        SELECT COUNT(*) as total_evaluations
        FROM evaluations e 
        WHERE e."studentId" = $1
          AND e."academicYearId" = $2
      `, [studentId, academicYearId]);

      // Attendance for the active academic year only.
      const attendanceStats = await this.studentsRepository.query(`
        SELECT 
          COUNT(*) as total_days,
          SUM(CASE WHEN ar.status IN ('present', 'late') THEN 1 ELSE 0 END) as present_days
        FROM attendance_records ar
        WHERE ar."studentId" = $1
          AND ar."academicYearId" = $2
      `, [studentId, academicYearId]);

      // Get task submissions stats
      const taskStats = await this.studentsRepository.query(`
        SELECT 
          COUNT(*) as total_tasks,
          SUM(CASE WHEN ts."submissionDate" IS NOT NULL THEN 1 ELSE 0 END) as completed_tasks
        FROM tasks t
        LEFT JOIN task_submissions ts ON t.id = ts."taskId" AND ts."studentId" = $1
        INNER JOIN subject_group_memberships m
          ON m."subjectAssignmentId" = t."subjectAssignmentId"
         AND m."studentId" = $1
         AND m."academicYearId" = $2
         AND m.status = 'active'
         AND m."effectiveFrom" <= CURRENT_DATE
         AND (m."effectiveTo" IS NULL OR m."effectiveTo" > CURRENT_DATE)
        WHERE t."academicYearId" = $2
          AND t."isActive" = true
          AND t.status IN ('published', 'closed')
      `, [studentId, academicYearId]);

      const totalEvaluations = parseInt(evaluationsCount[0]?.total_evaluations || '0');
      const attendanceData = attendanceStats[0];
      const totalDays = parseInt(attendanceData?.total_days || '0');
      const presentDays = parseInt(attendanceData?.present_days || '0');
      const attendanceRate = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 0;
      
      const taskData = taskStats[0];
      const totalTasks = parseInt(taskData?.total_tasks || '0');
      const completedTasks = parseInt(taskData?.completed_tasks || '0');
      const pendingTasks = totalTasks - completedTasks;

      return {
        totalEvaluations,
        attendanceRate,
        attendanceDays: `${presentDays}/${totalDays}`,
        completedTasks,
        pendingTasks,
        totalTasks,
        taskCompletionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0
      };
    } catch (error) {
      return this.emptyStudentStatistics();
    }
  }
}
