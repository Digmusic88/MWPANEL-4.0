import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Teacher } from './entities/teacher.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import { EmployeeNumberService } from './services/employee-number.service';
import { CurrentAcademicYearService } from '../academic-years/current-academic-year.service';
import { TeacherAccessService } from '../../common/teacher-access/teacher-access.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class TeachersService {
  constructor(
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(UserProfile)
    private profilesRepository: Repository<UserProfile>,
    @InjectRepository(SubjectAssignment)
    private subjectAssignmentsRepository: Repository<SubjectAssignment>,
    private employeeNumberService: EmployeeNumberService,
    private readonly currentAcademicYearService: CurrentAcademicYearService,
    private readonly teacherAccessService: TeacherAccessService,
  ) {}

  async findAll(includeInactive: boolean = false): Promise<Teacher[]> {
    const whereCondition: any = {};

    // Si no se solicita incluir inactivos, solo mostrar activos
    if (!includeInactive) {
      whereCondition.user = { isActive: true };
    }

    return this.teachersRepository.find({
      relations: ['user', 'user.profile', 'subjects', 'tutoredClasses'],
      where: whereCondition,
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<Teacher> {
    const teacher = await this.teachersRepository.findOne({
      where: { id },
      relations: ['user', 'user.profile', 'subjects', 'tutoredClasses'],
    });

    if (!teacher) {
      throw new NotFoundException(`Profesor con ID ${id} no encontrado`);
    }

    return teacher;
  }

  async create(createTeacherDto: CreateTeacherDto): Promise<Teacher> {
    
    const {
      employeeNumber,
      specialties,
      email,
      password,
      isActive = true,
      firstName,
      lastName,
      dateOfBirth,
      documentNumber,
      phone,
      address,
      education,
      hireDate,
      department,
      position,
    } = createTeacherDto;

    // Check if email already exists
    const existingUser = await this.usersRepository.findOne({ where: { email } });
    if (existingUser) {
      throw new ConflictException('El email ya está registrado');
    }

    // Generate employee number if not provided, otherwise validate the provided one
    let finalEmployeeNumber: string;
    
    if (employeeNumber && employeeNumber.trim() !== '') {
      // Validate provided employee number format
      if (!this.employeeNumberService.validateEmployeeFormat(employeeNumber)) {
        throw new ConflictException('El formato del número de empleado no es válido. Use el formato EMP-YYYY-NNNN');
      }
      
      // Check if provided employee number already exists
      const existingTeacher = await this.teachersRepository.findOne({ where: { employeeNumber } });
      if (existingTeacher) {
        throw new ConflictException('El número de empleado ya está registrado');
      }
      
      finalEmployeeNumber = employeeNumber;
    } else {
      // Generate automatic employee number
      finalEmployeeNumber = await this.employeeNumberService.generateUniqueEmployeeNumber();
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = this.usersRepository.create({
      email,
      passwordHash: hashedPassword,
      role: UserRole.TEACHER,
      isActive,
    });
    const savedUser = await this.usersRepository.save(user);

    // Create profile
    const profile = this.profilesRepository.create({
      firstName,
      lastName,
      dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
      documentNumber,
      phone,
      address,
      education,
      hireDate: hireDate ? new Date(hireDate) : undefined,
      department,
      position,
    });
    const savedProfile = await this.profilesRepository.save(profile);

    // Link profile to user
    savedUser.profile = savedProfile;
    await this.usersRepository.save(savedUser);

    // Create teacher
    const teacher = this.teachersRepository.create({
      employeeNumber: finalEmployeeNumber,
      specialties: specialties || [],
      user: savedUser,
    });

    return this.teachersRepository.save(teacher);
  }

  async update(id: string, updateTeacherDto: UpdateTeacherDto): Promise<Teacher> {
    const teacher = await this.findOne(id);
    
    const {
      employeeNumber,
      specialties,
      email,
      isActive,
      firstName,
      lastName,
      dateOfBirth,
      documentNumber,
      phone,
      address,
      education,
      hireDate,
      department,
      position,
      newPassword,
    } = updateTeacherDto;

    // Update teacher entity
    if (employeeNumber && employeeNumber !== teacher.employeeNumber) {
      const existingTeacher = await this.teachersRepository.findOne({ where: { employeeNumber } });
      if (existingTeacher && existingTeacher.id !== id) {
        throw new ConflictException('El número de empleado ya está registrado');
      }
      teacher.employeeNumber = employeeNumber;
    }

    if (specialties !== undefined) {
      teacher.specialties = specialties;
    }

    // Update user entity
    if (email && email !== teacher.user.email) {
      const existingUser = await this.usersRepository.findOne({ where: { email } });
      if (existingUser && existingUser.id !== teacher.user.id) {
        throw new ConflictException('El email ya está registrado');
      }
      teacher.user.email = email;
    }

    if (isActive !== undefined) {
      teacher.user.isActive = isActive;
    }

    // Handle password change if newPassword is provided - use entity virtual field
    if (newPassword && newPassword.trim() !== '') {
      teacher.user.password = newPassword; // This will trigger @BeforeUpdate hook
    }

    // Update profile entity
    const profile = teacher.user.profile;
    if (firstName) profile.firstName = firstName;
    if (lastName) profile.lastName = lastName;
    if (dateOfBirth) profile.dateOfBirth = new Date(dateOfBirth);
    if (documentNumber) profile.documentNumber = documentNumber;
    if (phone) profile.phone = phone;
    if (address) profile.address = address;
    if (education) profile.education = education;
    if (hireDate) profile.hireDate = new Date(hireDate);
    if (department) profile.department = department;
    if (position) profile.position = position;

    // Save updates
    await this.profilesRepository.save(profile);
    await this.usersRepository.save(teacher.user);
    await this.teachersRepository.save(teacher);

    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const teacher = await this.findOne(id);
    
    // Soft delete by deactivating the user
    teacher.user.isActive = false;
    await this.usersRepository.save(teacher.user);
  }

  /**
   * Los alumnos dados de baja (user.isActive = false) nunca deben contarse ni
   * listarse en el roster/estadísticas del profesor.
   */
  private withActiveStudentsOnly<T extends { students?: any[] }>(classGroups?: T[]): T[] {
    return (classGroups || []).map((cg) => ({
      ...cg,
      students: (cg.students || []).filter((s: any) => s.user?.isActive === true),
    }));
  }

  async getTeacherDashboard(userId: string): Promise<any> {
    // Find the teacher by user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: [
        'user', 
        'user.profile', 
        'subjects', 
        'tutoredClasses',
        'tutoredClasses.students',
        'tutoredClasses.students.user',
        'tutoredClasses.students.user.profile'
      ],
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses) as any;

    // Build dashboard data
    const dashboardData = {
      teacher: {
        id: teacher.id,
        employeeNumber: teacher.employeeNumber,
        specialties: teacher.specialties,
        user: {
          id: teacher.user.id,
          email: teacher.user.email,
          role: teacher.user.role,
          isActive: teacher.user.isActive,
          profile: teacher.user.profile
        }
      },
      summary: {
        totalClasses: teacher.tutoredClasses?.length || 0,
        totalStudents: teacher.tutoredClasses?.reduce((total, classGroup) => 
          total + (classGroup.students?.length || 0), 0
        ) || 0,
        totalSubjects: teacher.subjects?.length || 0,
      },
      classes: teacher.tutoredClasses?.map(classGroup => ({
        id: classGroup.id,
        name: classGroup.name,
        section: classGroup.section,
        studentsCount: classGroup.students?.length || 0,
        students: classGroup.students?.map(student => ({
          id: student.id,
          enrollmentNumber: student.enrollmentNumber,
          name: `${student.user.profile.firstName} ${student.user.profile.lastName}`
        })) || []
      })) || [],
      subjects: teacher.subjects || [],
      recentActivity: {
        // TODO: Add recent evaluations, attendance records, etc.
        lastLogin: teacher.user.lastLoginAt,
        updatedAt: teacher.updatedAt
      }
    };

    return dashboardData;
  }

  async getTeacherOverview(userId: string) {
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user', 'user.profile'],
    });
    if (!teacher) {
      const user = await this.usersRepository.findOne({
        where: { id: userId },
        relations: ['profile'],
      });
      return {
        teacher: {
          firstName: user?.profile?.firstName || '',
          department: user?.profile?.department || 'Sin departamento',
          position: user?.profile?.position || 'Profesor',
          employeeNumber: null,
          specialties: [],
        },
        kpis: { totalClasses: 0, totalStudents: 0, totalSubjects: 0, weeklyHours: 0 },
        pending: { grading: 0, attendance: 0 },
        recentEvaluations: [],
      };
    }

    const mgr = this.teachersRepository.manager;
    const academicYearId = await this.currentAcademicYearService.getCurrentId();
    if (!academicYearId) {
      const profile: any = teacher.user?.profile;
      return {
        teacher: {
          firstName: profile?.firstName || '',
          department: profile?.department || 'Sin departamento',
          position: profile?.position || 'Profesor',
          employeeNumber: teacher.employeeNumber,
          specialties: teacher.specialties || [],
        },
        academicYear: null,
        kpis: { totalClasses: 0, totalStudents: 0, totalSubjects: 0, weeklyHours: 0 },
        pending: { grading: 0, attendance: 0 },
        recentEvaluations: [],
      };
    }

    // Los indicadores del Home se calculan sobre la organización académica
    // vigente. No se usan tutorías ni subject_assignments históricos: esa era
    // la causa de mezclar 2025-2026 con 2026-2027 y duplicar cifras.
    const metricRows = await mgr.query(
      `WITH teacher_assignments AS (
         SELECT DISTINCT sa.id, sa."subjectId"
         FROM subject_assignments sa
         WHERE sa."academicYearId" = $2
           AND sa."organizationStatus" IN ('active', 'finalized')
           AND sa."archivedAt" IS NULL
           AND (sa."validFrom" IS NULL OR sa."validFrom" <= CURRENT_DATE)
           AND (sa."validTo" IS NULL OR sa."validTo" >= CURRENT_DATE)
           AND (
             sa."teacherId" = $1
             OR EXISTS (
               SELECT 1 FROM subject_group_teachers sgt
               WHERE sgt."subjectAssignmentId" = sa.id
                 AND sgt."teacherId" = $1
                 AND sgt.status = 'active'
                 AND sgt."effectiveFrom" <= CURRENT_DATE
                 AND (sgt."effectiveTo" IS NULL OR sgt."effectiveTo" > CURRENT_DATE)
             )
           )
       ), roster AS (
         SELECT count(DISTINCT m."studentId")::int AS students
         FROM subject_group_memberships m
         JOIN teacher_assignments ta ON ta.id = m."subjectAssignmentId"
         JOIN students st ON st.id = m."studentId"
         JOIN users u ON u.id = st."userId" AND u."isActive" = true
         WHERE m.status = 'active'
           AND m."effectiveFrom" <= CURRENT_DATE
           AND (m."effectiveTo" IS NULL OR m."effectiveTo" > CURRENT_DATE)
       ), timetable AS (
         SELECT COALESCE(sum(
           EXTRACT(epoch FROM (ss."endTime" - ss."startTime")) / 3600.0
           * CASE
               WHEN ss."recurrenceType" IN ('alternating', 'fortnightly') THEN 0.5
               WHEN ss."recurrenceType" = 'one_off' THEN 0
               ELSE 1
             END
         ), 0)::numeric AS hours
         FROM schedule_sessions ss
         JOIN teacher_assignments ta ON ta.id = ss."subjectAssignmentId"
         WHERE ss.status = 'active'
           AND ss."isActive" = true
           AND ss."startDate" <= CURRENT_DATE
           AND ss."endDate" >= CURRENT_DATE
       )
       SELECT count(*)::int AS "totalClasses",
              count(DISTINCT ta."subjectId")::int AS "totalSubjects",
              COALESCE((SELECT students FROM roster), 0)::int AS "totalStudents",
              round(COALESCE((SELECT hours FROM timetable), 0), 2) AS "weeklyHours"
       FROM teacher_assignments ta`,
      [teacher.id, academicYearId],
    );
    const metrics = metricRows[0] || {};
    const totalClasses = Number(metrics.totalClasses) || 0;
    const totalStudents = Number(metrics.totalStudents) || 0;
    const totalSubjects = Number(metrics.totalSubjects) || 0;
    const weeklyHours = Number(metrics.weeklyHours) || 0;

    const gradingRows = await mgr.query(
      `SELECT count(*)::int AS n FROM task_submissions sub
       JOIN tasks t ON t.id = sub."taskId"
       WHERE t."teacherId" = $1
         AND t."academicYearId" = $2
         AND t."isActive" = true
         AND sub.status IN ('submitted','late')
         AND sub."isGraded" = false`,
      [teacher.id, academicYearId],
    );
    const grading = gradingRows[0]?.n || 0;

    const pendingAbsenceRequests: Array<{
      id: string;
      classGroupId: string;
      studentId: string;
      date: string;
    }> = await mgr.query(
      `SELECT DISTINCT ar.id,
              ar."classGroupId" AS "classGroupId",
              ar."studentId" AS "studentId",
              ar.date::text AS date
       FROM attendance_requests ar
       JOIN class_groups cg ON cg.id = ar."classGroupId"
       WHERE cg."academicYearId" = $1
         AND ar.type = 'absence'
         AND ar.status = 'pending'`,
      [academicYearId],
    );
    const reviewable = await Promise.all(
      pendingAbsenceRequests.map((request) =>
        this.teacherAccessService.canTeacherReviewAttendanceRequest(
          userId,
          request.classGroupId,
          request.studentId,
          request.date,
        ),
      ),
    );
    const attendance = reviewable.filter(Boolean).length;

    const recentEvaluations = await mgr.query(
      `SELECT e.id, e.status, e."overallScore" AS "overallScore", to_char(e."createdAt",'YYYY-MM-DD') AS date,
              (up."firstName" || ' ' || up."lastName") AS "studentName",
              subj.name AS "subjectName"
       FROM evaluations e
       JOIN students st ON st.id = e."studentId"
       JOIN user_profiles up ON up."userId" = st."userId"
       LEFT JOIN subjects subj ON subj.id = e."subjectId"
       WHERE e."teacherId" = $1 AND e."academicYearId" = $2
       ORDER BY e."createdAt" DESC LIMIT 4`,
      [teacher.id, academicYearId],
    );

    const profile: any = teacher.user?.profile;
    return {
      teacher: {
        firstName: profile?.firstName || '',
        department: profile?.department || 'Sin departamento',
        position: profile?.position || 'Profesor',
        employeeNumber: teacher.employeeNumber,
        specialties: teacher.specialties || [],
      },
      academicYear: await this.currentAcademicYearService.getCurrentName(),
      kpis: { totalClasses, totalStudents, totalSubjects, weeklyHours },
      pending: { grading, attendance },
      recentEvaluations,
    };
  }

  async findByUserId(userId: string): Promise<Teacher> {
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: [
        'user', 
        'user.profile', 
        'subjects',
        'tutoredClasses',
        'tutoredClasses.students',
        'tutoredClasses.students.user',
        'tutoredClasses.students.user.profile',
        'subjectAssignments',
        'subjectAssignments.subject',
        'subjectAssignments.classGroup'
      ],
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const currentAcademicYearId = await this.currentAcademicYearService.getCurrentId();
    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses)
      .filter((group: any) => !currentAcademicYearId || !group.academicYearId || group.academicYearId === currentAcademicYearId) as any;
    teacher.subjectAssignments = (teacher.subjectAssignments || [])
      .filter((assignment: any) =>
        (!currentAcademicYearId || !assignment.academicYearId || assignment.academicYearId === currentAcademicYearId)
        && !assignment.archivedAt
        && ['active', 'legacy'].includes(assignment.organizationStatus || 'legacy'),
      );

    return teacher;
  }

  async getTeacherStatistics(userId: string): Promise<any> {
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user', 'user.profile', 'subjectAssignments', 'subjectAssignments.subject', 'tutoredClasses', 'tutoredClasses.students', 'tutoredClasses.students.user'],
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    teacher.tutoredClasses = this.withActiveStudentsOnly(teacher.tutoredClasses) as any;

    // Calculate real statistics from database
    const totalClasses = teacher.tutoredClasses?.length || 0;
    const totalStudents = teacher.tutoredClasses?.reduce((sum, classGroup) => 
      sum + (classGroup.students?.length || 0), 0) || 0;
    const totalSubjects = teacher.subjectAssignments?.length || 0;

    // Calculate weekly hours from subject assignments
    const weeklyHours = teacher.subjectAssignments?.reduce((sum, assignment) => {
      return sum + (assignment.weeklyHours || 0);
    }, 0) || 0;

    return {
      totalClasses,
      totalStudents,
      totalSubjects,
      weeklyHours,
      specialties: teacher.specialties || [],
      employeeNumber: teacher.employeeNumber,
      department: teacher.user?.profile?.department || 'Sin departamento',
      position: teacher.user?.profile?.position || 'Profesor',
      isActive: teacher.user?.isActive || false,
      lastActivity: teacher.user?.lastLoginAt || teacher.updatedAt
    };
  }

  async getTeacherSchedules(userId: string): Promise<any[]> {
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user', 'user.profile', 'subjectAssignments', 'subjectAssignments.subject', 'subjectAssignments.classGroup'],
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    const schedules = teacher.subjectAssignments?.map((assignment, index) => {
      const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
      const timeSlots = ['08:00-09:00', '09:00-10:00', '10:30-11:30', '11:30-12:30', '12:30-13:30'];

      return {
        id: `schedule-${assignment.id}`,
        subject: assignment.subject?.name || 'Sin asignatura',
        classGroup: assignment.classGroup?.name || 'Sin grupo',
        dayOfWeek: days[index % days.length],
        timeSlot: timeSlots[index % timeSlots.length],
        classroom: `Aula ${100 + index}`,
        duration: assignment.weeklyHours * 60 / 5 || 60,
        isActive: true
      };
    }) || [];

    return schedules;
  }

}
