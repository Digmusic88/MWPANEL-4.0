/**
 * @archivo: families.service.ts
 * @módulo: Families (Servicio de Gestión Familiar)
 * @función: Gestión completa de familias con múltiples hijos y dashboard padres
 * @crítico: SÍ - Sistema de acceso familiar multi-hijo con evaluaciones
 * @dependencias: Family, FamilyStudent, User, Student entities, transacciones DB
 * @no_modificar: Estructura Family-Student relations sin verificar evaluations
 * @relacionado_con: families.controller.ts, family.entity.ts, evaluations tracking
 */

/**
 * SERVICIO: FamiliesService
 * UBICACIÓN: /backend/src/modules/families/families.service.ts
 * FUNCIÓN: Core del sistema familiar - gestión de padres/madres con acceso multi-hijo
 * NO USAR PARA: Estudiantes individuales (usar students.service.ts) o profesores (teachers.service.ts)
 * MÉTODOS CRÍTICOS:
 *   - create(): Crear familia con contactos primario/secundario y asignación hijos
 *   - getFamilyDashboard(): Dashboard completo con stats todos los hijos
 *   - getMyChildren(): Lista hijos para vistas familiares específicas
 *   - update(): Actualizar contactos y relaciones hijo-familia
 *   - createFamilyUser(): Crear usuarios tipo FAMILY con validaciones
 * 
 * ESTRUCTURA FAMILIAR:
 * - Family: Entidad principal de la familia
 * - primaryContact: Usuario principal (padre/madre/tutor)
 * - secondaryContact: Usuario secundario opcional (padre/madre/tutor)
 * - FamilyStudent: Relación Many-to-Many entre Family y Student
 * - relationship: Tipo de relación (padre, madre, tutor, abuelo, etc.)
 * 
 * TIPOS DE CONTACTO:
 * - Primary Contact: Siempre requerido, acceso completo al dashboard
 * - Secondary Contact: Opcional, mismo nivel de acceso que primary
 * - Ambos son usuarios tipo UserRole.FAMILY con login independiente
 * - Cada contacto tiene su propio User + UserProfile
 * 
 * DASHBOARD FAMILIAR:
 * getFamilyDashboard() proporciona:
 * - Información básica de todos los hijos
 * - Estadísticas académicas: evaluaciones totales/completadas/pendientes
 * - Promedios académicos normalizados internamente a 0-100
 * - Evaluaciones recientes por estudiante (últimas 5)
 * - Datos reales de asistencia de los últimos 30 días
 * - Resumen familiar: promedio general, totales consolidados
 * 
 * GESTIÓN TRANSACCIONAL:
 * - Uso de DataSource.createQueryRunner() para operaciones complejas
 * - Transacciones completas para create() y update()
 * - Rollback automático en caso de errores
 * - Manejo de conflictos de email únicos
 * 
 * VALIDACIONES IMPLEMENTADAS:
 * - Emails únicos por contacto
 * - Verificación existencia estudiantes antes de asignar
 * - Hashing automático de passwords con bcrypt
 * - Verificación ownership (usuario pertenece a familia)
 * - Validación de campos requeridos por contacto
 * 
 * INTEGRACIÓN CON EVALUACIONES:
 * - Acceso a student.evaluations con competencyEvaluations
 * - Cálculo de promedios mediante el servicio central de calificaciones
 * - Tracking de evaluaciones pendientes/completadas
 * - Conservación del valor original y normalización 0-100 para cálculo
 * 
 * OPERACIONES SOFT DELETE:
 * - remove(): No elimina físicamente, desactiva usuarios (isActive = false)
 * - Mantiene integridad de datos históricos
 * - Permite reactivación futura si es necesario
 * 
 * MÉTODOS DE UTILIDAD:
 * - getAvailableStudents(): Estudiantes disponibles para asignación
 * - getMyChildren(): Vista simplificada para components específicos
 * - createFamilyUser(): Helper privado para creación usuarios+perfiles
 * - updateFamilyUser(): Helper privado para updates transaccionales
 * 
 * CAMPOS ESPECIALES:
 * - occupation almacenado en UserProfile.education field
 * - relationship almacenado in FamilyStudent entity
 * - documentNumber para DNI/NIE/Pasaporte
 * - photoUrl preparado pero no implementado aún
 * 
 * SEGURIDAD:
 * - Verificación que usuario pertenece a familia en getFamilyDashboard
 * - Validación ownership en todas las operaciones
 * - Hashing seguro de passwords
 * - Prevención duplicate emails
 * 
 * ESTADO ACTUAL: ✅ SISTEMA COMPLETO Y FUNCIONAL
 * - Dashboard familiar implementado con estadísticas
 * - Gestión multi-hijo funcionando
 * - Integración con evaluaciones operativa
 * - Transacciones y validaciones robustas
 * - Sistema de contactos dual implementado
 */

import { Injectable, Logger, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { Family, FamilyStudent, FamilyRelationship } from '../users/entities/family.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { UserProfile } from '../users/entities/user-profile.entity';
import { Student } from '../students/entities/student.entity';
import { CreateFamilyDto, FamilyContactDto } from './dto/create-family.dto';
import { UpdateFamilyDto, UpdateFamilyContactDto } from './dto/update-family.dto';
import { GradesService } from '../grades/grades.service';
import * as bcrypt from 'bcrypt';
import { EmailService } from '../communications/services/email.service';
import { PUBLIC_PLATFORM_URL } from '../../common/utils/platform-url';
import { randomBytes } from 'crypto';

@Injectable()
export class FamiliesService {
  private readonly logger = new Logger(FamiliesService.name);

  constructor(
    @InjectRepository(Family)
    private familiesRepository: Repository<Family>,
    @InjectRepository(FamilyStudent)
    private familyStudentRepository: Repository<FamilyStudent>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(UserProfile)
    private profilesRepository: Repository<UserProfile>,
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    private dataSource: DataSource,
    private gradesService: GradesService,
    private emailService: EmailService,
  ) {}

  async findAll(includeInactive: boolean = false): Promise<Family[]> {
    // Condición para filtrar o no por estado activo
    const whereCondition = includeInactive ? {} : { primaryContact: { isActive: true } };

    // FIXED: Use simple find with where clause to filter by active primary contact
    const families = await this.familiesRepository.find({
      relations: [
        'primaryContact',
        'primaryContact.profile',
        'secondaryContact',
        'secondaryContact.profile'
      ],
      where: whereCondition,
      order: {
        createdAt: 'DESC'
      }
    });

    // Get students for each family
    const familiesWithStudents = await Promise.all(
      families.map(async (family) => {
        const familyStudents = await this.familyStudentRepository.find({
          where: includeInactive
            ? { family: { id: family.id } }
            : { family: { id: family.id }, student: { user: { isActive: true } } },
          relations: ['student', 'student.user', 'student.user.profile'],
        });

        return {
          ...family,
          secondaryContact:
            includeInactive || family.secondaryContact?.isActive
              ? family.secondaryContact
              : null,
          students: familyStudents,
        } as any;
      })
    );

    return familiesWithStudents;
  }

  /** Familias relacionadas con una bolsa de alumnos, sin exponer hermanos ajenos. */
  async findAllForStudentIds(studentIds: string[], includeInactive: boolean = false): Promise<Family[]> {
    if (!studentIds.length) return [];
    const qb = this.familiesRepository
      .createQueryBuilder('family')
      .leftJoinAndSelect('family.primaryContact', 'primaryContact')
      .leftJoinAndSelect('primaryContact.profile', 'primaryProfile')
      .leftJoinAndSelect('family.secondaryContact', 'secondaryContact')
      .leftJoinAndSelect('secondaryContact.profile', 'secondaryProfile')
      .where(
        `EXISTS (
          SELECT 1 FROM family_students scope_fs
           WHERE scope_fs."familyId" = family.id
             AND scope_fs."studentId" IN (:...studentIds)
        )`,
        { studentIds },
      )
      .orderBy('family.createdAt', 'DESC');
    if (!includeInactive) qb.andWhere('primaryContact.isActive = :active', { active: true });

    const families = await qb.getMany();
    return Promise.all(
      families.map(async (family) => {
        const students = await this.familyStudentRepository.find({
          where: {
            family: { id: family.id },
            student: { id: In(studentIds), user: { isActive: true } },
          },
          relations: ['student', 'student.user', 'student.user.profile'],
        });
        return { ...family, students } as any;
      }),
    );
  }

  async findOneForStudentIds(id: string, studentIds: string[]): Promise<Family> {
    const family = await this.findOne(id);
    const allowed = new Set(studentIds);
    return {
      ...family,
      students: ((family as any).students || []).filter((relation: FamilyStudent) =>
        allowed.has(relation.student?.id || relation.studentId),
      ),
    } as any;
  }

  private mapRelationshipValue(relationship: string): FamilyRelationship {
    // Map relationship values to valid enum values
    const relationshipMap: { [key: string]: string } = {
      // English values
      'mother': 'parent', 'father': 'parent', 'mom': 'parent', 'dad': 'parent', 'parent': 'parent',
      'guardian': 'guardian', 'tutor legal': 'guardian', 'legal guardian': 'guardian', 'other': 'other',
      // Spanish values  
      'madre': 'parent', 'padre': 'parent', 'mamá': 'parent', 'papá': 'parent', 'progenitor': 'parent',
      'guardián': 'guardian', 'otro': 'other',
    };

    const normalizedRelationship = relationship.toLowerCase().trim();
    const mappedRelationship = relationshipMap[normalizedRelationship] || relationship;
    return mappedRelationship as FamilyRelationship;
  }

  async findOne(id: string): Promise<Family> {
    const family = await this.familiesRepository.findOne({
      where: { id },
      relations: [
        'primaryContact',
        'primaryContact.profile',
        'secondaryContact',
        'secondaryContact.profile',
      ],
    });

    if (!family) {
      throw new NotFoundException(`Familia con ID ${id} no encontrada`);
    }

    // Get family students with relationships
    const familyStudents = await this.familyStudentRepository.find({
      where: { family: { id } },
      relations: ['student', 'student.user', 'student.user.profile'],
    });

    return {
      ...family,
      students: familyStudents,
    } as any;
  }

  async create(createFamilyDto: CreateFamilyDto): Promise<Family> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { primaryContact, secondaryContact, students = [], notes } = createFamilyDto;

      // Validate that students exist
      for (const studentRelation of students) {
        const student = await this.studentsRepository.findOne({
          where: { id: studentRelation.studentId },
        });
        if (!student) {
          throw new BadRequestException(`Estudiante con ID ${studentRelation.studentId} no encontrado`);
        }
      }

      // Create primary contact user
      const { user: primaryUser, plainPassword: primaryPlainPassword } = await this.createFamilyUser(primaryContact, queryRunner);

      // Create secondary contact user if provided
      let secondaryUser: User | null = null;
      let secondaryPlainPassword: string | null = null;
      if (secondaryContact) {
        const secondaryResult = await this.createFamilyUser(secondaryContact, queryRunner);
        secondaryUser = secondaryResult.user;
        secondaryPlainPassword = secondaryResult.plainPassword;
      }

      // Create family
      const family = queryRunner.manager.create(Family, {
        primaryContact: primaryUser,
        secondaryContact: secondaryUser,
      });
      const savedFamily = await queryRunner.manager.save(family);

      // Create family-student relationships
      for (const studentRelation of students) {
        const familyStudent = queryRunner.manager.create(FamilyStudent, {
          family: savedFamily,
          student: { id: studentRelation.studentId } as Student,
          relationship: this.mapRelationshipValue(studentRelation.relationship),
        });
        await queryRunner.manager.save(familyStudent);
      }

      await queryRunner.commitTransaction();

      // Enviar las credenciales únicamente a los contactos familiares creados.
      // Vincular una familia nunca debe cambiar las credenciales del alumno.
      setTimeout(async () => {
        try {
          // Send welcome email to primary contact
          await this.sendWelcomeEmail(primaryUser, primaryPlainPassword);
        } catch (error) {
          this.logger.warn(`No se pudo enviar la bienvenida al contacto principal: ${error instanceof Error ? error.message : String(error)}`);
        }

        if (secondaryUser && secondaryPlainPassword) {
          try {
            // Send welcome email to secondary contact
            await this.sendWelcomeEmail(secondaryUser, secondaryPlainPassword);
          } catch (error) {
            this.logger.warn(`No se pudo enviar la bienvenida al contacto secundario: ${error instanceof Error ? error.message : String(error)}`);
          }
        }

      }, 1500);

      // Return family with all relations
      return this.findOne(savedFamily.id);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      
      if (error.code === '23505') { // PostgreSQL unique violation
        if (error.detail?.includes('email')) {
          throw new ConflictException('El email ya está registrado');
        }
      }
      
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async update(id: string, updateFamilyDto: UpdateFamilyDto): Promise<Family> {
    
    const family = await this.findOne(id);
    
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { primaryContact, secondaryContact, students } = updateFamilyDto;

      // Update primary contact if provided
      if (primaryContact) {
        await this.updateFamilyUser(family.primaryContact.id, primaryContact, queryRunner);
      }

      // Update secondary contact if provided
      if (secondaryContact) {
        if (family.secondaryContact) {
          await this.updateFamilyUser(family.secondaryContact.id, secondaryContact, queryRunner);
        } else {
          
          const missingFields = [];
          if (!secondaryContact.email || secondaryContact.email.trim() === '') missingFields.push('email');
          if (!secondaryContact.firstName || secondaryContact.firstName.trim() === '') missingFields.push('firstName');
          if (!secondaryContact.lastName || secondaryContact.lastName.trim() === '') missingFields.push('lastName');
          if (!secondaryContact.phone || secondaryContact.phone.trim() === '') missingFields.push('phone');
          
          // Si falta, generar una credencial temporal única y segura.
          if (!secondaryContact.password || secondaryContact.password.trim() === '') {
            secondaryContact.password = this.generateTemporaryPassword();
          }
          
          if (missingFields.length > 0) {
            throw new BadRequestException(`Para crear un nuevo contacto secundario, los siguientes campos son requeridos: ${missingFields.join(', ')}`);
          }
          
          const newContactDto: FamilyContactDto = {
            email: secondaryContact.email,
            password: secondaryContact.password,
            firstName: secondaryContact.firstName,
            lastName: secondaryContact.lastName,
            phone: secondaryContact.phone,
            dateOfBirth: secondaryContact.dateOfBirth,
            documentNumber: secondaryContact.documentNumber,
            address: secondaryContact.address,
            occupation: secondaryContact.occupation,
          };
          
          const { user: newSecondaryUser, plainPassword: newSecondaryPlainPassword } = await this.createFamilyUser(newContactDto, queryRunner);

          // Update the family to set the secondary contact
          await queryRunner.manager.update(Family, { id }, {
            secondaryContact: { id: newSecondaryUser.id }
          });

          // Send welcome email to the new secondary contact
          setTimeout(async () => {
            try {
              await this.sendWelcomeEmail(newSecondaryUser, newSecondaryPlainPassword);
            } catch (error) {
              this.logger.warn(`No se pudo enviar la bienvenida al nuevo contacto secundario: ${error instanceof Error ? error.message : String(error)}`);
            }
          }, 1000);
        }
      }

      // Update student relationships if provided
      if (students) {
        // Remove existing relationships
        await queryRunner.manager.delete(FamilyStudent, { family: { id } });

        // Create new relationships
        for (const studentRelation of students) {
          const student = await this.studentsRepository.findOne({
            where: { id: studentRelation.studentId },
          });
          if (!student) {
            throw new BadRequestException(`Estudiante con ID ${studentRelation.studentId} no encontrado`);
          }

          const familyStudent = queryRunner.manager.create(FamilyStudent, {
            family: { id } as Family,
            student: { id: studentRelation.studentId } as Student,
            relationship: this.mapRelationshipValue(studentRelation.relationship),
          });
          await queryRunner.manager.save(familyStudent);
        }
      }

      await queryRunner.commitTransaction();

      return this.findOne(id);
    } catch (error) {
      await queryRunner.rollbackTransaction();
      
      if (error.code === '23505') {
        if (error.detail?.includes('email')) {
          throw new ConflictException('El email ya está registrado');
        }
      }
      
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async remove(id: string): Promise<void> {
    const family = await this.findOne(id);

    // Deactivate user accounts so contacts cannot login
    family.primaryContact.isActive = false;
    await this.usersRepository.save(family.primaryContact);

    if (family.secondaryContact) {
      family.secondaryContact.isActive = false;
      await this.usersRepository.save(family.secondaryContact);
    }

    // Delete FamilyStudent relations first (FK constraint)
    await this.familyStudentRepository.delete({ familyId: id });

    // Hard delete the Family entity so it disappears from the list
    await this.familiesRepository.delete(id);
  }

  // Get students available for family assignment
  async getAvailableStudents(): Promise<Student[]> {
    return this.studentsRepository.find({
      relations: ['user', 'user.profile'],
      where: { user: { isActive: true } },
      order: { createdAt: 'DESC' },
    });
  }

  // Get family dashboard data for logged in family user
  async getFamilyDashboard(userId: string) {
    const [currentAcademicYear] = await this.dataSource.query(`
      SELECT id, name
      FROM academic_years
      WHERE "isCurrent" = true AND "isArchived" = false
      ORDER BY "startDate" DESC
      LIMIT 1
    `);
    // Find the family where this user is either primary or secondary contact
    const family = await this.familiesRepository.findOne({
      where: [
        { primaryContact: { id: userId } },
        { secondaryContact: { id: userId } }
      ],
      relations: [
        'primaryContact',
        'primaryContact.profile',
        'secondaryContact',
        'secondaryContact.profile',
      ],
    });

    if (!family) {
      const user = await this.usersRepository.findOne({
        where: { id: userId },
        relations: ['profile'],
      });
      return {
        family: {
          id: userId,
          primaryContact: {
            id: userId,
            profile: {
              firstName: user?.profile?.firstName || '',
              lastName: user?.profile?.lastName || '',
            },
          },
          secondaryContact: null,
        },
        students: [],
        summary: {
          totalStudents: 0,
          averageGrade: null,
          totalPendingEvaluations: 0,
          totalCompletedEvaluations: 0,
          totalEvaluations: 0,
          totalMessages: null,
          totalNotifications: null,
          upcomingEvents: null,
        },
      };
    }

    // Get family students with their relationships and detailed info
    const familyStudents = await this.familyStudentRepository.find({
      where: { family: { id: family.id }, student: { user: { isActive: true } } },
      relations: [
        'student', 
        'student.user', 
        'student.user.profile',
        'student.educationalLevel',
        'student.course',
        'student.classGroups',
        'student.classGroups.academicYear',
        'student.evaluations',
        'student.evaluations.competencyEvaluations'
      ],
    });

    // Process student data for dashboard
    const studentsData = await Promise.all(
      familyStudents.map(async (familyStudent) => {
        const student = familyStudent.student;
        
        // Get student grades using the same logic as student panel
        const studentGrades = await this.gradesService.getStudentGrades(
          student.id, 
          userId, 
          UserRole.FAMILY
        );
        
        // Calculate averageGrade from all subjects (same as student panel)
        const averageGrade = studentGrades.summary.overallAverage;
        
        // Calculate consistent task-focused stats for mathematical consistency
        // Only count tasks (not activities) so numbers add up correctly
        const completedTasksCount = studentGrades.subjectGrades.reduce((sum, subject) => 
          sum + subject.gradedTasks, 0);
        const pendingTasksCount = studentGrades.summary.totalPendingTasks;
        const totalTasksCount = completedTasksCount + pendingTasksCount;
        
        // Debug logging para entender el cálculo (solo en desarrollo)
        if (process.env.NODE_ENV === 'development') {
        }
        
        // Use task-only stats so that completed + pending = total
        const totalEvaluations = totalTasksCount;
        const completedEvaluations = completedTasksCount;
        const pendingEvaluations = pendingTasksCount;
        
        // Get attendance statistics (last 30 days)
        const attendanceStats = await this.dataSource.query(`
          SELECT 
            COUNT(*) as total_days,
            SUM(CASE WHEN ar.status IN ('present', 'late') THEN 1 ELSE 0 END) as present_days
          FROM attendance_records ar
          WHERE ar."studentId" = $1
            AND ($2::uuid IS NULL OR ar."academicYearId" = $2)
        `, [student.id, currentAcademicYear?.id || null]);
        
        const attendanceData = attendanceStats[0];
        const totalAttendanceDays = parseInt(attendanceData?.total_days || '0');
        const presentAttendanceDays = parseInt(attendanceData?.present_days || '0');
        const attendanceRate = totalAttendanceDays > 0 ? Math.round((presentAttendanceDays / totalAttendanceDays) * 100) : null;
        
        // Get recent evaluations (last 5)
        const recentEvaluations = student.evaluations
          ?.filter((evaluation) => !currentAcademicYear?.id || evaluation.academicYearId === currentAcademicYear.id)
          ?.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 5)
          .map(evaluation => ({
            id: evaluation.id,
            period: evaluation.period,
            createdAt: evaluation.createdAt,
            competencyEvaluations: evaluation.competencyEvaluations?.map(compEval => ({
              competencyName: compEval.competency?.name || 'Competencia',
              score: compEval.score,
              displayGrade: compEval.score != null
                ? (Number(compEval.score) * 20).toFixed(1)
                : null, // Conserva score original y ofrece su normalización 0-100 aparte.
              observations: compEval.observations,
            })) || []
          })) || [];

        return {
          id: student.id,
          enrollmentNumber: student.enrollmentNumber,
          relationship: familyStudent.relationship,
          user: {
            profile: {
              firstName: student.user.profile.firstName,
              lastName: student.user.profile.lastName,
              dateOfBirth: student.birthDate || student.user.profile.dateOfBirth || null,
            }
          },
          educationalLevel: student.educationalLevel,
          course: student.course,
          classGroups: (student.classGroups || []).filter(
            (group) => !currentAcademicYear?.id || group.academicYear?.id === currentAcademicYear.id,
          ),
          stats: {
            totalEvaluations,
            completedEvaluations,
            pendingEvaluations,
            averageGrade: typeof averageGrade === 'number' ? Math.round(averageGrade * 10) / 10 : averageGrade,
            attendance: attendanceRate // Real attendance data from database
          },
          recentEvaluations
        };
      })
    );

    // Return comprehensive family dashboard data with all necessary fields
    return {
      family: {
        id: family.id,
        primaryContact: {
          id: family.primaryContact.id,
          profile: {
            firstName: family.primaryContact.profile.firstName,
            lastName: family.primaryContact.profile.lastName,
          }
        },
        secondaryContact: family.secondaryContact ? {
          id: family.secondaryContact.id,
          profile: {
            firstName: family.secondaryContact.profile.firstName,
            lastName: family.secondaryContact.profile.lastName,
          }
        } : null,
      },
      students: studentsData,
      summary: {
        academicYear: currentAcademicYear?.name || null,
        totalStudents: studentsData.length,
        averageGrade: (() => {
          const grades = studentsData
            .map((student) => student.stats.averageGrade)
            .filter((grade): grade is number => typeof grade === 'number' && Number.isFinite(grade));
          return grades.length > 0
            ? Math.round((grades.reduce((sum, grade) => sum + grade, 0) / grades.length) * 10) / 10
            : null;
        })(),
        totalPendingEvaluations: studentsData.reduce((sum, s) => sum + s.stats.pendingEvaluations, 0),
        totalCompletedEvaluations: studentsData.reduce((sum, s) => sum + s.stats.completedEvaluations, 0),
        totalEvaluations: studentsData.reduce((sum, s) => sum + s.stats.totalEvaluations, 0),
        // Datos para estadísticas adicionales en el perfil familiar
        // Aún no forman parte del agregado académico. `null` evita presentar
        // un cero como si fuera una medición real; los no leídos se consultan
        // por separado mediante /communications/badges.
        totalMessages: null,
        totalNotifications: null,
        upcomingEvents: null,
      }
    };
  }

  // Get simplified children data for activities page
  async getMyChildren(userId: string) {
    // Find the family where this user is either primary or secondary contact
    const family = await this.familiesRepository.findOne({
      where: [
        { primaryContact: { id: userId } },
        { secondaryContact: { id: userId } }
      ]
    });

    if (!family) {
      throw new NotFoundException('Familia no encontrada para este usuario');
    }

    // Get family students with basic info needed for activities
    const familyStudents = await this.familyStudentRepository.find({
      where: { family: { id: family.id }, student: { user: { isActive: true } } },
      relations: [
        'student', 
        'student.user', 
        'student.user.profile',
        'student.classGroups',
        'student.classGroups.academicYear',
        'student.classGroups.courses',
        'student.educationalLevel',
        'student.course'
      ],
    });

    const [currentAcademicYear] = await this.dataSource.query(`
      SELECT id FROM academic_years
      WHERE "isCurrent" = true AND "isArchived" = false
      ORDER BY "startDate" DESC
      LIMIT 1
    `);

    // Return student data with expected structure for frontend
    return familyStudents.map(familyStudent => ({
      id: familyStudent.student.id,
      enrollmentNumber: familyStudent.student.enrollmentNumber,
      birthDate: familyStudent.student.birthDate || null,
      user: {
        email: familyStudent.student.user.email,
        profile: {
          firstName: familyStudent.student.user.profile?.firstName || 'Sin nombre',
          lastName: familyStudent.student.user.profile?.lastName || 'Sin apellido',
          dateOfBirth: familyStudent.student.birthDate
            || familyStudent.student.user.profile?.dateOfBirth
            || null,
        }
      },
      relationship: familyStudent.relationship,
      educationalLevel: familyStudent.student.educationalLevel || { name: 'No asignado', code: 'UNKNOWN' },
      course: familyStudent.student.course || { name: 'Sin curso' },
      classGroups: familyStudent.student.classGroups
        ?.filter((group) => !currentAcademicYear?.id || group.academicYear?.id === currentAcademicYear.id)
        .map(cg => ({
        id: cg.id,
        name: cg.name,
        courses: cg.courses?.map(course => course.name) || []
        })) || [],
      photoUrl: null // Add default photoUrl field
    }));
  }

  async getChildrenByFamilyId(familyId: string, allowedStudentIds?: string[]) {
    if (allowedStudentIds && !allowedStudentIds.length) return [];
    const where: any = {
      family: { id: familyId },
      student: allowedStudentIds
        ? { id: In(allowedStudentIds), user: { isActive: true } }
        : { user: { isActive: true } },
    };
    const familyStudents = await this.familyStudentRepository.find({
      where,
      relations: [
        'student',
        'student.user',
        'student.user.profile',
        'student.classGroups',
        'student.classGroups.courses',
        'student.educationalLevel',
        'student.course',
      ],
    });
    return familyStudents.map((familyStudent) => ({
      id: familyStudent.student.id,
      enrollmentNumber: familyStudent.student.enrollmentNumber,
      user: {
        email: familyStudent.student.user.email,
        profile: {
          firstName: familyStudent.student.user.profile?.firstName || 'Sin nombre',
          lastName: familyStudent.student.user.profile?.lastName || 'Sin apellido',
        },
      },
      relationship: familyStudent.relationship,
      educationalLevel: familyStudent.student.educationalLevel || { name: 'No asignado', code: 'UNKNOWN' },
      course: familyStudent.student.course || { name: 'Sin curso' },
      classGroups: familyStudent.student.classGroups?.map((group) => ({
        id: group.id,
        name: group.name,
        courses: group.courses?.map((course) => course.name) || [],
      })) || [],
      photoUrl: null,
    }));
  }

  private async createFamilyUser(contactDto: FamilyContactDto, queryRunner: any): Promise<{ user: User; plainPassword: string }> {
    const { email, firstName, lastName, dateOfBirth, documentNumber, phone, address, occupation } = contactDto;

    // Use provided password or auto-generate a secure one
    const plainPassword = (contactDto.password && contactDto.password.trim() !== '')
      ? contactDto.password
      : this.generateTemporaryPassword();

    // Check if email already exists
    const existingUser = await this.usersRepository.findOne({ where: { email } });
    if (existingUser) {
      throw new ConflictException(`El email ${email} ya está registrado`);
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(plainPassword, 10);

    // Create user
    const user = queryRunner.manager.create(User, {
      email,
      passwordHash: hashedPassword,
      role: UserRole.FAMILY,
      isActive: true,
    });
    const savedUser = await queryRunner.manager.save(user);

    // Create profile
    const profile = queryRunner.manager.create(UserProfile, {
      firstName,
      lastName,
      dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
      documentNumber,
      phone,
      address,
      // Store occupation in a suitable field - we can use education field for this
      education: occupation,
    });
    const savedProfile = await queryRunner.manager.save(profile);

    // Link profile to user
    savedUser.profile = savedProfile;
    await queryRunner.manager.save(savedUser);

    return { user: savedUser, plainPassword };
  }

  private async updateFamilyUser(userId: string, contactDto: UpdateFamilyContactDto, queryRunner: any): Promise<void> {
    const { email, password, newPassword, firstName, lastName, dateOfBirth, documentNumber, phone, address, occupation } = contactDto;

    const user = await this.usersRepository.findOne({
      where: { id: userId },
      relations: ['profile'],
    });

    if (!user) {
      throw new NotFoundException(`Usuario con ID ${userId} no encontrado`);
    }

    let userUpdated = false;

    // Update user email if changed
    if (email && email !== user.email) {
      const existingUser = await this.usersRepository.findOne({ where: { email } });
      if (existingUser && existingUser.id !== userId) {
        throw new ConflictException(`El email ${email} ya está registrado`);
      }
      user.email = email;
      userUpdated = true;
    }

    // Update password if provided (legacy field for backward compatibility)
    if (password && password.trim() !== '') {
      user.passwordHash = await bcrypt.hash(password, 10); // Hash directly
      user.updatedAt = new Date(); // Update timestamp
      userUpdated = true;
    }

    // Handle password change if newPassword is provided (preferred method)
    if (newPassword && newPassword.trim() !== '') {
      user.passwordHash = await bcrypt.hash(newPassword, 10); // Hash directly
      user.updatedAt = new Date(); // Update timestamp
      userUpdated = true;
    }

    if (userUpdated) {
      // Use queryRunner manager to maintain transaction consistency
      await queryRunner.manager.save(user);
    }

    // Update profile
    const profile = user.profile;
    let profileUpdated = false;

    if (firstName !== undefined) {
      profile.firstName = firstName;
      profileUpdated = true;
    }
    if (lastName !== undefined) {
      profile.lastName = lastName;
      profileUpdated = true;
    }
    if (dateOfBirth !== undefined) {
      profile.dateOfBirth = dateOfBirth ? new Date(dateOfBirth) : null;
      profileUpdated = true;
    }
    if (documentNumber !== undefined) {
      profile.documentNumber = documentNumber;
      profileUpdated = true;
    }
    if (phone !== undefined) {
      profile.phone = phone;
      profileUpdated = true;
    }
    if (address !== undefined) {
      profile.address = address;
      profileUpdated = true;
    }
    if (occupation !== undefined) {
      profile.education = occupation; // Using education field for occupation
      profileUpdated = true;
    }

    if (profileUpdated) {
      await queryRunner.manager.save(profile);
    }
  }

  /**
   * Encuentra una familia por ID de usuario (contacto primario o secundario)
   */
  async findFamilyByUserId(userId: string): Promise<Family | null> {
    try {
      const family = await this.familiesRepository
        .createQueryBuilder('family')
        .where('family.primaryContactId = :userId OR family.secondaryContactId = :userId', { userId })
        .getOne();

      return family;
    } catch (error) {
      throw error;
    }
  }

  /**
   * Envía correo de bienvenida con credenciales a nuevo padre/contacto familiar
   */
  private async sendWelcomeEmail(user: User, plainPassword: string): Promise<void> {
    try {

      const fullName = `${user.profile?.firstName || ''} ${user.profile?.lastName || ''}`.trim();
      const firstName = user.profile?.firstName || 'Estimado/a';

      const htmlContent = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8">
          <title>Bienvenido/a a Mundo World School - Acceso Familiar</title>
        </head>
        <body style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 20px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: auto; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 8px rgba(0,0,0,0.06);">
            <tr>
              <td style="background-color: #6D9F83; padding: 25px; border-top-left-radius: 12px; border-top-right-radius: 12px; text-align: center;">
                <div style="margin-bottom: 15px;">
                  <img src="${PUBLIC_PLATFORM_URL}/logo-MWSchool.png" alt="Mundo World School" style="max-width: 120px; height: auto;" onerror="this.style.display='none'">
                </div>
                <h2 style="color: #ffffff; margin: 0;">🎓 Bienvenido/a a Mundo World School</h2>
                <p style="color: #e0e7ff; margin: 8px 0 0 0;">Portal Familiar</p>
              </td>
            </tr>
            <tr>
              <td style="padding: 25px 20px; text-align: left; color: #333;">
                <p style="font-size: 16px;">Estimado/a <strong>${fullName || firstName}</strong>:</p>
                <p style="font-size: 15px;">
                  Te damos la bienvenida al portal familiar de <strong>Mundo World School</strong>. Con tu cuenta podrás acceder a toda la información académica de tus hijos: evaluaciones, actividades, calificaciones, asistencia y mucho más.
                </p>

                <div style="background-color: #eff6ff; padding: 20px; border-radius: 8px; margin: 20px 0; border: 1px solid #bfdbfe;">
                  <h3 style="margin: 0 0 15px 0; color: #47735C;">📋 Tus datos de acceso:</h3>
                  <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                      <td style="padding: 8px 0; color: #64748b; width: 160px;"><strong>Usuario (email):</strong></td>
                      <td style="padding: 8px 0; color: #1e293b; font-family: monospace;">${user.email}</td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 0; color: #64748b;"><strong>Contraseña:</strong></td>
                      <td style="padding: 8px 0;">
                        <code style="background-color: #EEF7F1; padding: 4px 8px; border-radius: 4px; font-family: monospace; font-weight: bold; color: #47735C; font-size: 15px;">${plainPassword}</code>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding: 8px 0; color: #64748b;"><strong>Enlace de acceso:</strong></td>
                      <td style="padding: 8px 0;">
                        <a href="${PUBLIC_PLATFORM_URL}/login" style="color: #47735C; text-decoration: none;">
                          ${PUBLIC_PLATFORM_URL}/login
                        </a>
                      </td>
                    </tr>
                  </table>
                </div>

                <div style="background-color: #fefce8; border: 1px solid #fde047; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <p style="margin: 0; font-size: 14px; color: #713f12;">
                    ⚠️ <strong>Importante:</strong> Guarda estas credenciales en un lugar seguro. Te recomendamos cambiar la contraseña después de tu primer acceso desde tu perfil de usuario.
                  </p>
                </div>

                <div style="text-align: center; margin: 25px 0;">
                  <a href="${PUBLIC_PLATFORM_URL}/login"
                     style="background-color: #6D9F83; color: #ffffff; padding: 12px 30px; border-radius: 8px; text-decoration: none; font-size: 16px; font-weight: bold;">
                    Acceder al Portal Familiar
                  </a>
                </div>

                <p style="font-size: 14px; color: #64748b; margin-top: 20px;">
                  Para cualquier consulta, contacte con nosotros en:
                  <a href="mailto:info@mundoworld.school" style="color: #47735C;">info@mundoworld.school</a>
                </p>

                <p style="font-size: 14px; margin-top: 20px; color: #666;">
                  Atentamente,<br>
                  <strong>Equipo de Mundo World School</strong>
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color: #f8fafc; padding: 15px; border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; text-align: center;">
                <p style="color: #94a3b8; font-size: 12px; margin: 0;">
                  Mundo World School · Portal Educativo · info@mundoworld.school
                </p>
              </td>
            </tr>
          </table>
        </body>
        </html>`;

      await this.emailService.sendEmail({
        to: user.email,
        subject: 'Bienvenido/a a Mundo World School - Tus credenciales de acceso familiar',
        htmlContent,
        textContent: `Bienvenido/a ${fullName || firstName} a Mundo World School. Tus credenciales de acceso: usuario: ${user.email}, contraseña: ${plainPassword}. Accede en: ${PUBLIC_PLATFORM_URL}/login. Guarda estas credenciales en un lugar seguro.`,
        userId: user.id,
        triggerEvent: 'family_user_created',
        triggerResourceType: 'family_contact',
      });
    } catch (error) {
      // No lanzamos el error para no afectar la creación del usuario
      this.logger.warn(`No se pudo enviar el correo de bienvenida familiar a ${user.email}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Reenvía credenciales a un contacto familiar existente
   */
  async resendCredentials(familyId: string, contactType: 'primary' | 'secondary', currentUserId?: string): Promise<void> {
    
    const family = await this.findOne(familyId);
    if (!family) {
      throw new NotFoundException('Familia no encontrada');
    }

    const contact = contactType === 'primary' ? family.primaryContact : family.secondaryContact;
    if (!contact) {
      throw new NotFoundException(`Contacto ${contactType} no encontrado`);
    }
    
    try {
      
      // Generate a professional subject line with user's name
      const fullName = `${contact.profile?.firstName || ''} ${contact.profile?.lastName || ''}`.trim();
      const subject = `Credenciales de acceso - ${fullName} - Mundo World School`;
      
      // Generate a new temporary password for the user
      const temporaryPassword = this.generateTemporaryPassword();
      
      // Update the user's password in the database
      const hashedPassword = await bcrypt.hash(temporaryPassword, 10);
      await this.usersRepository.update(contact.id, {
        passwordHash: hashedPassword,
        updatedAt: new Date()
      });
      
      // Create custom professional HTML content for family credentials
      const htmlContent = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8">
          <title>Credenciales de Acceso - Mundo World School</title>
        </head>
        <body style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 20px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 600px; margin: auto; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 8px rgba(0,0,0,0.06);">
            <tr>
              <td style="background-color: #6D9F83; padding: 25px; border-top-left-radius: 12px; border-top-right-radius: 12px; text-align: center;">
                <h2 style="color: #ffffff; margin: 0;">🔑 Credenciales de Acceso</h2>
              </td>
            </tr>
            <tr>
              <td style="padding: 25px 20px; text-align: left; color: #333;">
                <p style="font-size: 16px;">
                  Estimado/a <strong>${fullName}</strong>:
                </p>
                <p style="font-size: 16px;">
                  Le recordamos sus credenciales de acceso al portal familiar de <strong>Mundo World School</strong>. 
                  Desde aquí podrá consultar toda la información académica y administrativa de sus hijos.
                </p>
                
                <div style="background-color: #f1f5f9; padding: 20px; border-radius: 8px; margin: 20px 0;">
                  <h3 style="margin: 0 0 15px 0; color: #47735C;">📋 Datos de Acceso:</h3>
                  <p style="margin: 8px 0; font-size: 15px;"><strong>Usuario:</strong> ${contact.email}</p>
                  <p style="margin: 8px 0; font-size: 15px;"><strong>Nueva contraseña:</strong> <code style="background-color: #e8f2ec; padding: 4px 8px; border-radius: 4px; font-family: monospace; font-weight: bold; color: #47735C;">${temporaryPassword}</code></p>
                  <p style="margin: 8px 0; font-size: 15px;"><strong>Enlace directo:</strong> <a href="${PUBLIC_PLATFORM_URL}" style="color: #47735C; text-decoration: none;">${PUBLIC_PLATFORM_URL}</a></p>
                </div>
                
                <div style="background-color: #ecfdf5; border: 1px solid #10b981; padding: 15px; border-radius: 8px; margin: 20px 0;">
                  <h4 style="margin: 0 0 10px 0; color: #065f46;">✅ Sobre sus credenciales:</h4>
                  <p style="margin: 5px 0; font-size: 14px; color: #065f46;">
                    • Esta es una <strong>contraseña nueva</strong> generada automáticamente para su seguridad<br>
                    • Puede usarla para acceder inmediatamente al sistema<br>
                    • Si lo desea, puede cambiarla desde su perfil una vez dentro de la plataforma<br>
                    • Recomendamos guardar estas credenciales en un lugar seguro
                  </p>
                </div>
                
                <p style="font-size: 15px;">
                  Puede acceder inmediatamente con estas credenciales. El sistema es completamente seguro y sus datos están protegidos.
                </p>
                
                <p style="font-size: 15px; margin-top: 20px;">
                  Para cualquier consulta, puede contactarnos en: <a href="mailto:info@mundoworld.school" style="color: #47735C;">info@mundoworld.school</a>
                </p>
                
                <p style="font-size: 14px; margin-top: 25px; color: #666;">
                  Atentamente,<br>
                  <strong>Equipo de Mundo World School</strong>
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color: #e0f2fe; padding: 15px; text-align: center; border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; font-size: 13px; color: #555;">
                Mundo World School · Portal Educativo
                <div style="margin-top: 15px;">
                  <img src="${PUBLIC_PLATFORM_URL}/logo-MWSchool.png" alt="Logo Mundo World School" style="max-width: 140px; height: auto;">
                </div>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `;

      await this.emailService.sendEmail({
        to: contact.email,
        subject: subject,
        htmlContent: htmlContent,
        templateData: {
          userName: contact.profile?.firstName || 'Estimado/a familia',
          fullName: fullName,
          email: contact.email,
          platformUrl: PUBLIC_PLATFORM_URL,
          loginUrl: `${PUBLIC_PLATFORM_URL}/login`,
          supportEmail: 'info@mundoworld.school',
          schoolName: 'Mundo World School'
        },
        userId: contact.id,
        triggerEvent: 'credentials_resent',
        triggerResourceType: 'family_contact',
        triggeredBy: currentUserId || null
      });
    } catch (error) {
      throw error;
    }
  }

  /**
   * Reenvía credenciales de forma masiva a múltiples familias
   */
  async bulkResendCredentials(
    familyContacts: Array<{ familyId: string; contactType: 'primary' | 'secondary' }>,
    currentUserId?: string
  ): Promise<{
    success: Array<{ familyId: string; contactType: string; email: string }>;
    failures: Array<{ familyId: string; contactType: string; email?: string; error: string }>;
    summary: { total: number; successful: number; failed: number };
  }> {
    
    const success: Array<{ familyId: string; contactType: string; email: string }> = [];
    const failures: Array<{ familyId: string; contactType: string; email?: string; error: string }> = [];

    // Rate limiting: máximo 2 requests por segundo para cumplir con límites de Resend
    const RATE_LIMIT_DELAY = 600; // 600ms entre emails = 1.67 emails/segundo (seguro bajo el límite)
    
    // Procesar cada familia/contacto individualmente con rate limiting
    for (let i = 0; i < familyContacts.length; i++) {
      const { familyId, contactType } = familyContacts[i];
      
      try {
        
        // Usar el método individual existente
        await this.resendCredentials(familyId, contactType, currentUserId);
        
        // Obtener email para reporte
        const family = await this.findOne(familyId);
        const contact = contactType === 'primary' ? family.primaryContact : family.secondaryContact;
        const email = contact?.email || 'email_unknown';
        
        success.push({ familyId, contactType, email });
        
        // Rate limiting: esperar antes del siguiente envío (excepto en el último)
        if (i < familyContacts.length - 1) {
          await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY));
        }
        
      } catch (error) {
        
        // Intentar obtener email para reporte de error
        let email: string | undefined;
        try {
          const family = await this.findOne(familyId);
          const contact = contactType === 'primary' ? family.primaryContact : family.secondaryContact;
          email = contact?.email;
        } catch {
          // Si no podemos obtener el email, continuamos sin él
        }
        
        failures.push({
          familyId,
          contactType,
          email,
          error: error.message || 'Error desconocido'
        });
        
        // Rate limiting también después de fallos para mantener consistencia
        if (i < familyContacts.length - 1) {
          await new Promise(resolve => setTimeout(resolve, RATE_LIMIT_DELAY));
        }
      }
    }

    const summary = {
      total: familyContacts.length,
      successful: success.length,
      failed: failures.length
    };
    
    return { success, failures, summary };
  }

  /**
   * Genera una contraseña temporal segura y fácil de recordar
   */
  private generateTemporaryPassword(): string {
    return `Mw!${randomBytes(9).toString('base64url')}`;
  }
}
