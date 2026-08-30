import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets } from 'typeorm';
import { Classroom } from '../students/entities/classroom.entity';
import { TimeSlot } from '../students/entities/time-slot.entity';
import { ScheduleSession } from '../students/entities/schedule-session.entity';
import { AcademicCalendar } from '../students/entities/academic-calendar.entity';
import { EducationalLevel } from '../students/entities/educational-level.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { Student } from '../students/entities/student.entity';
import { CreateClassroomDto } from './dto/create-classroom.dto';
import { UpdateClassroomDto } from './dto/update-classroom.dto';
import { CreateTimeSlotDto } from './dto/create-time-slot.dto';
import { UpdateTimeSlotDto } from './dto/update-time-slot.dto';
import { CreateScheduleSessionDto } from './dto/create-schedule-session.dto';
import { UpdateScheduleSessionDto } from './dto/update-schedule-session.dto';

@Injectable()
export class SchedulesService {
  constructor(
    @InjectRepository(Classroom)
    private readonly classroomRepository: Repository<Classroom>,
    @InjectRepository(TimeSlot)
    private readonly timeSlotRepository: Repository<TimeSlot>,
    @InjectRepository(ScheduleSession)
    private readonly scheduleSessionRepository: Repository<ScheduleSession>,
    @InjectRepository(AcademicCalendar)
    private readonly academicCalendarRepository: Repository<AcademicCalendar>,
    @InjectRepository(EducationalLevel)
    private readonly educationalLevelRepository: Repository<EducationalLevel>,
    @InjectRepository(SubjectAssignment)
    private readonly subjectAssignmentRepository: Repository<SubjectAssignment>,
    @InjectRepository(AcademicYear)
    private readonly academicYearRepository: Repository<AcademicYear>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
  ) {}

  // ==================== CLASSROOMS ====================

  async findAllClassrooms(): Promise<Classroom[]> {
    return this.classroomRepository.find({
      relations: ['preferredEducationalLevel'],
      order: { building: 'ASC', floor: 'ASC', name: 'ASC' },
    });
  }

  async findOneClassroom(id: string): Promise<Classroom> {
    const classroom = await this.classroomRepository.findOne({
      where: { id },
      relations: ['preferredEducationalLevel'],
    });

    if (!classroom) {
      throw new NotFoundException(`Aula con ID ${id} no encontrada`);
    }

    return classroom;
  }

  async createClassroom(createClassroomDto: CreateClassroomDto): Promise<Classroom> {
    const { preferredEducationalLevelId, ...classroomData } = createClassroomDto;

    // Check if code already exists
    const existingClassroom = await this.classroomRepository.findOne({
      where: { code: createClassroomDto.code },
    });

    if (existingClassroom) {
      throw new ConflictException(`Ya existe un aula con el código ${createClassroomDto.code}`);
    }

    const classroom = this.classroomRepository.create(classroomData);

    // Set educational level if provided
    if (preferredEducationalLevelId) {
      const educationalLevel = await this.educationalLevelRepository.findOne({
        where: { id: preferredEducationalLevelId },
      });
      if (!educationalLevel) {
        throw new NotFoundException(`Nivel educativo con ID ${preferredEducationalLevelId} no encontrado`);
      }
      classroom.preferredEducationalLevel = educationalLevel;
    }

    return this.classroomRepository.save(classroom);
  }

  async updateClassroom(id: string, updateClassroomDto: UpdateClassroomDto): Promise<Classroom> {
    const classroom = await this.findOneClassroom(id);
    const { preferredEducationalLevelId, ...updateData } = updateClassroomDto;

    // Check code uniqueness if being updated
    if (updateData.code && updateData.code !== classroom.code) {
      const existingClassroom = await this.classroomRepository.findOne({
        where: { code: updateData.code },
      });
      if (existingClassroom) {
        throw new ConflictException(`Ya existe un aula con el código ${updateData.code}`);
      }
    }

    // Update educational level if provided
    if (preferredEducationalLevelId) {
      const educationalLevel = await this.educationalLevelRepository.findOne({
        where: { id: preferredEducationalLevelId },
      });
      if (!educationalLevel) {
        throw new NotFoundException(`Nivel educativo con ID ${preferredEducationalLevelId} no encontrado`);
      }
      classroom.preferredEducationalLevel = educationalLevel;
    }

    Object.assign(classroom, updateData);
    return this.classroomRepository.save(classroom);
  }

  async removeClassroom(id: string): Promise<void> {
    const classroom = await this.findOneClassroom(id);

    // Check if classroom is being used in any active schedule session
    const activeSchedules = await this.scheduleSessionRepository.count({
      where: { classroom: { id }, isActive: true },
    });

    if (activeSchedules > 0) {
      throw new BadRequestException(`No se puede eliminar el aula ${classroom.name} porque tiene horarios activos asignados`);
    }

    await this.classroomRepository.remove(classroom);
  }

  // ==================== TIME SLOTS ====================

  async findAllTimeSlots(): Promise<TimeSlot[]> {
    return this.timeSlotRepository.find({
      relations: ['educationalLevel'],
      order: { educationalLevel: { code: 'ASC' }, order: 'ASC' },
    });
  }

  async findTimeSlotsByEducationalLevel(educationalLevelId: string): Promise<TimeSlot[]> {
    return this.timeSlotRepository.find({
      where: { educationalLevel: { id: educationalLevelId } },
      relations: ['educationalLevel'],
      order: { order: 'ASC' },
    });
  }

  async findOneTimeSlot(id: string): Promise<TimeSlot> {
    const timeSlot = await this.timeSlotRepository.findOne({
      where: { id },
      relations: ['educationalLevel'],
    });

    if (!timeSlot) {
      throw new NotFoundException(`Franja horaria con ID ${id} no encontrada`);
    }

    return timeSlot;
  }

  async createTimeSlot(createTimeSlotDto: CreateTimeSlotDto): Promise<TimeSlot> {
    const { educationalLevelId, ...timeSlotData } = createTimeSlotDto;

    // Validate educational level exists
    const educationalLevel = await this.educationalLevelRepository.findOne({
      where: { id: educationalLevelId },
    });
    if (!educationalLevel) {
      throw new NotFoundException(`Nivel educativo con ID ${educationalLevelId} no encontrado`);
    }

    // Validate time format and logic
    if (timeSlotData.startTime >= timeSlotData.endTime) {
      throw new BadRequestException('La hora de inicio debe ser anterior a la hora de fin');
    }

    // Check for overlapping time slots in the same educational level
    const overlappingSlot = await this.timeSlotRepository
      .createQueryBuilder('timeSlot')
      .where('timeSlot.educationalLevel.id = :educationalLevelId', { educationalLevelId })
      .andWhere('timeSlot.isActive = true')
      .andWhere('(timeSlot.startTime < :endTime AND timeSlot.endTime > :startTime)', {
        startTime: timeSlotData.startTime,
        endTime: timeSlotData.endTime,
      })
      .getOne();

    if (overlappingSlot) {
      throw new ConflictException(`Ya existe una franja horaria que se superpone: ${overlappingSlot.name}`);
    }

    const timeSlot = this.timeSlotRepository.create({
      ...timeSlotData,
      educationalLevel,
    });

    return this.timeSlotRepository.save(timeSlot);
  }

  async updateTimeSlot(id: string, updateTimeSlotDto: UpdateTimeSlotDto): Promise<TimeSlot> {
    const timeSlot = await this.findOneTimeSlot(id);
    const { educationalLevelId, ...updateData } = updateTimeSlotDto;

    // Update educational level if provided
    if (educationalLevelId) {
      const educationalLevel = await this.educationalLevelRepository.findOne({
        where: { id: educationalLevelId },
      });
      if (!educationalLevel) {
        throw new NotFoundException(`Nivel educativo con ID ${educationalLevelId} no encontrado`);
      }
      timeSlot.educationalLevel = educationalLevel;
    }

    // Validate time logic if being updated
    const startTime = updateData.startTime || timeSlot.startTime;
    const endTime = updateData.endTime || timeSlot.endTime;
    if (startTime >= endTime) {
      throw new BadRequestException('La hora de inicio debe ser anterior a la hora de fin');
    }

    Object.assign(timeSlot, updateData);
    return this.timeSlotRepository.save(timeSlot);
  }

  async removeTimeSlot(id: string): Promise<void> {
    const timeSlot = await this.findOneTimeSlot(id);

    // Check if time slot is being used in any active schedule session
    const activeSchedules = await this.scheduleSessionRepository.count({
      where: { timeSlot: { id }, isActive: true },
    });

    if (activeSchedules > 0) {
      throw new BadRequestException(`No se puede eliminar la franja horaria ${timeSlot.name} porque tiene horarios activos asignados`);
    }

    await this.timeSlotRepository.remove(timeSlot);
  }

  // ==================== SCHEDULE SESSIONS ====================

  async findAllScheduleSessions(): Promise<ScheduleSession[]> {
    return this.scheduleSessionRepository.find({
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'classroom',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', timeSlot: { order: 'ASC' } },
    });
  }

  async findScheduleSessionsByTeacher(teacherId: string): Promise<ScheduleSession[]> {
    return this.scheduleSessionRepository.find({
      where: { 
        subjectAssignment: { teacher: { id: teacherId } },
        isActive: true 
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'classroom',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', timeSlot: { order: 'ASC' } },
    });
  }

  async findScheduleSessionsByTeacherUser(userId: string): Promise<ScheduleSession[]> {
    return this.scheduleSessionRepository.find({
      where: {
        subjectAssignment: { teacher: { user: { id: userId } } },
        isActive: true,
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'classroom',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', timeSlot: { order: 'ASC' } },
    });
  }

  async findScheduleSessionsByClassGroup(classGroupId: string): Promise<ScheduleSession[]> {
    return this.scheduleSessionRepository.find({
      where: { 
        subjectAssignment: { classGroup: { id: classGroupId } },
        isActive: true 
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.subject',
        'classroom',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', timeSlot: { order: 'ASC' } },
    });
  }

  async findScheduleSessionsForStudent(userId: string): Promise<ScheduleSession[]> {
    const student = await this.studentRepository.findOne({
      where: { user: { id: userId } },
      relations: ['classGroups'],
    });
    if (!student) return [];
    const classGroupIds = (student.classGroups || []).map(cg => cg.id);

    const qb = this.scheduleSessionRepository
      .createQueryBuilder('session')
      .leftJoinAndSelect('session.subjectAssignment', 'assignment')
      .leftJoinAndSelect('assignment.teacher', 'teacher')
      .leftJoinAndSelect('teacher.user', 'teacherUser')
      .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
      .leftJoinAndSelect('assignment.subject', 'subject')
      .leftJoinAndSelect('assignment.classGroup', 'classGroup')
      .leftJoinAndSelect('session.classroom', 'classroom')
      .leftJoinAndSelect('session.timeSlot', 'timeSlot')
      .leftJoinAndSelect('session.academicYear', 'academicYear')
      .where('session.isActive = :isActive', { isActive: true })
      .andWhere(new Brackets(w => {
        w.where(
          'EXISTS (SELECT 1 FROM subject_assignment_students sas WHERE sas."subjectAssignmentId" = assignment.id AND sas."studentId" = :sid)',
        ).orWhere(new Brackets(w2 => {
          w2.where('NOT EXISTS (SELECT 1 FROM subject_assignment_students sas2 WHERE sas2."subjectAssignmentId" = assignment.id)');
          if (classGroupIds.length) {
            w2.andWhere('assignment.classGroupId IN (:...cgids)', { cgids: classGroupIds });
            w2.andWhere(
              'NOT EXISTS (SELECT 1 FROM subject_assignment_students sx ' +
              'JOIN subject_assignments ax ON ax.id = sx."subjectAssignmentId" ' +
              'WHERE sx."studentId" = :sid AND ax."subjectId" = assignment."subjectId" ' +
              'AND ax."academicYearId" = assignment."academicYearId")',
            );
          } else {
            w2.andWhere('1 = 0');
          }
        }));
      }))
      .setParameter('sid', student.id)
      .orderBy('session.dayOfWeek', 'ASC')
      .addOrderBy('timeSlot.order', 'ASC');

    return qb.getMany();
  }

  async findScheduleSessionsByClassroom(classroomId: string): Promise<ScheduleSession[]> {
    return this.scheduleSessionRepository.find({
      where: { 
        classroom: { id: classroomId },
        isActive: true 
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', timeSlot: { order: 'ASC' } },
    });
  }

  async createScheduleSession(createScheduleSessionDto: CreateScheduleSessionDto): Promise<ScheduleSession> {
    const {
      subjectAssignmentId,
      classroomId,
      timeSlotId,
      academicYearId,
      ...sessionData
    } = createScheduleSessionDto;

    // Validate all referenced entities exist
    const subjectAssignment = await this.subjectAssignmentRepository.findOne({
      where: { id: subjectAssignmentId },
      relations: ['teacher', 'subject', 'classGroup'],
    });
    if (!subjectAssignment) {
      throw new NotFoundException(`Asignación de asignatura con ID ${subjectAssignmentId} no encontrada`);
    }

    const classroom = await this.classroomRepository.findOne({
      where: { id: classroomId },
    });
    if (!classroom) {
      throw new NotFoundException(`Aula con ID ${classroomId} no encontrada`);
    }

    const timeSlot = await this.timeSlotRepository.findOne({
      where: { id: timeSlotId },
    });
    if (!timeSlot) {
      throw new NotFoundException(`Franja horaria con ID ${timeSlotId} no encontrada`);
    }

    const academicYear = await this.academicYearRepository.findOne({
      where: { id: academicYearId },
    });
    if (!academicYear) {
      throw new NotFoundException(`Año académico con ID ${academicYearId} no encontrado`);
    }

    const scheduleSession = this.scheduleSessionRepository.create({
      ...sessionData,
      subjectAssignment,
      classroom,
      timeSlot,
      academicYear,
    });

    return this.scheduleSessionRepository.save(scheduleSession);
  }

  async updateScheduleSession(id: string, updateScheduleSessionDto: UpdateScheduleSessionDto): Promise<ScheduleSession> {
    const scheduleSession = await this.scheduleSessionRepository.findOne({
      where: { id },
      relations: ['subjectAssignment', 'classroom', 'timeSlot', 'academicYear'],
    });

    if (!scheduleSession) {
      throw new NotFoundException(`Sesión de horario con ID ${id} no encontrada`);
    }

    // Update referenced entities if IDs are provided
    if (updateScheduleSessionDto.subjectAssignmentId) {
      const subjectAssignment = await this.subjectAssignmentRepository.findOne({
        where: { id: updateScheduleSessionDto.subjectAssignmentId },
      });
      if (!subjectAssignment) {
        throw new NotFoundException(`Asignación de asignatura con ID ${updateScheduleSessionDto.subjectAssignmentId} no encontrada`);
      }
      scheduleSession.subjectAssignment = subjectAssignment;
    }

    if (updateScheduleSessionDto.classroomId) {
      const classroom = await this.classroomRepository.findOne({
        where: { id: updateScheduleSessionDto.classroomId },
      });
      if (!classroom) {
        throw new NotFoundException(`Aula con ID ${updateScheduleSessionDto.classroomId} no encontrada`);
      }
      scheduleSession.classroom = classroom;
    }

    if (updateScheduleSessionDto.timeSlotId) {
      const timeSlot = await this.timeSlotRepository.findOne({
        where: { id: updateScheduleSessionDto.timeSlotId },
      });
      if (!timeSlot) {
        throw new NotFoundException(`Franja horaria con ID ${updateScheduleSessionDto.timeSlotId} no encontrada`);
      }
      scheduleSession.timeSlot = timeSlot;
    }

    if (updateScheduleSessionDto.academicYearId) {
      const academicYear = await this.academicYearRepository.findOne({
        where: { id: updateScheduleSessionDto.academicYearId },
      });
      if (!academicYear) {
        throw new NotFoundException(`Año académico con ID ${updateScheduleSessionDto.academicYearId} no encontrado`);
      }
      scheduleSession.academicYear = academicYear;
    }

    // Update other fields (solo los definidos — evita pisar con undefined en PATCH parcial)
    if (updateScheduleSessionDto.dayOfWeek !== undefined) scheduleSession.dayOfWeek = updateScheduleSessionDto.dayOfWeek;
    if (updateScheduleSessionDto.startDate !== undefined) scheduleSession.startDate = updateScheduleSessionDto.startDate as any;
    if (updateScheduleSessionDto.endDate !== undefined) scheduleSession.endDate = updateScheduleSessionDto.endDate as any;
    if (updateScheduleSessionDto.isActive !== undefined) scheduleSession.isActive = updateScheduleSessionDto.isActive;
    if (updateScheduleSessionDto.notes !== undefined) scheduleSession.notes = updateScheduleSessionDto.notes;

    return this.scheduleSessionRepository.save(scheduleSession);
  }

  async removeScheduleSession(id: string): Promise<void> {
    const scheduleSession = await this.scheduleSessionRepository.findOne({
      where: { id },
    });

    if (!scheduleSession) {
      throw new NotFoundException(`Sesión de horario con ID ${id} no encontrada`);
    }

    await this.scheduleSessionRepository.remove(scheduleSession);
  }

  // ==================== GRID DATA (read-only, para rejilla editable) ====================

  async getScheduleGridByClassGroup(classGroupId: string, academicYearId: string) {
    // Resolver el educationalLevel del grupo: class_group → course → cycle → educationalLevel
    const rows: Array<{ levelId: string }> = await this.scheduleSessionRepository.manager.query(
      `SELECT DISTINCT c.id AS "levelId"
       FROM class_groups cg
       JOIN class_group_courses cgc ON cgc."classGroupId" = cg.id
       JOIN courses co ON co.id = cgc."courseId"
       JOIN cycles cy ON cy.id = co."cycleId"
       JOIN educational_levels c ON c.id = cy."educationalLevelId"
       WHERE cg.id = $1
       LIMIT 1`,
      [classGroupId],
    );
    const levelId = rows[0]?.levelId ?? null;
    const timeSlots = levelId
      ? await this.timeSlotRepository.find({
          where: { educationalLevel: { id: levelId }, isActive: true },
          order: { order: 'ASC' },
        })
      : [];
    const sessions = await this.findScheduleSessionsByClassGroup(classGroupId);
    return { timeSlots, sessions };
  }

  // ==================== TASK 3: GUARD DE SOLAPE DE ALUMNO ====================

  async getAssignmentSlots(assignmentId: string): Promise<ScheduleSession[]> {
    return this.scheduleSessionRepository.find({
      where: { subjectAssignment: { id: assignmentId }, isActive: true },
      relations: ['timeSlot', 'subjectAssignment', 'subjectAssignment.subject'],
    });
  }

  async getStudentScheduleSlots(studentId: string, excludeAssignmentId?: string, academicYearId?: string): Promise<ScheduleSession[]> {
    const student = await this.studentRepository.findOne({
      where: { id: studentId },
      relations: ['classGroups'],
    });
    if (!student) return [];
    const classGroupIds = (student.classGroups || []).map(cg => cg.id);

    const qb = this.scheduleSessionRepository
      .createQueryBuilder('session')
      .leftJoinAndSelect('session.subjectAssignment', 'assignment')
      .leftJoinAndSelect('assignment.subject', 'subject')
      .leftJoinAndSelect('session.timeSlot', 'timeSlot')
      .where('session.isActive = :active', { active: true });
    if (excludeAssignmentId) {
      qb.andWhere(
        'NOT EXISTS (SELECT 1 FROM subject_assignments axt WHERE axt.id = :exq ' +
        'AND axt."subjectId" = assignment."subjectId" AND axt."academicYearId" = assignment."academicYearId")',
        { exq: excludeAssignmentId },
      );
    }
    if (academicYearId) {
      qb.andWhere('"session"."academicYearId" = :ayid', { ayid: academicYearId });
    }
    qb.andWhere(new Brackets(w => {
      w.where(
        'EXISTS (SELECT 1 FROM subject_assignment_students sas WHERE sas."subjectAssignmentId" = assignment.id AND sas."studentId" = :sid)',
      ).orWhere(new Brackets(w2 => {
        w2.where('NOT EXISTS (SELECT 1 FROM subject_assignment_students sas2 WHERE sas2."subjectAssignmentId" = assignment.id)');
        if (classGroupIds.length) {
          w2.andWhere('assignment.classGroupId IN (:...cgids)', { cgids: classGroupIds });
          w2.andWhere(
            'NOT EXISTS (SELECT 1 FROM subject_assignment_students sx ' +
            'JOIN subject_assignments ax ON ax.id = sx."subjectAssignmentId" ' +
            'WHERE sx."studentId" = :sid AND ax."subjectId" = assignment."subjectId" ' +
            'AND ax."academicYearId" = assignment."academicYearId")',
          );
        } else {
          w2.andWhere('1 = 0');
        }
      }));
    }));
    qb.setParameter('sid', studentId);
    return qb.getMany();
  }

  private slotMinutes(ts: TimeSlot): number {
    // "HH:MM:SS" → minutos
    const [sh, sm] = (ts.startTime || '0:0').split(':').map(Number);
    const [eh, em] = (ts.endTime || '0:0').split(':').map(Number);
    return (eh * 60 + em) - (sh * 60 + sm);
  }

  async getStudentWeeklyHours(studentId: string, academicYearId?: string) {
    let yearId = academicYearId;
    if (!yearId) {
      const cur = await this.academicYearRepository.findOne({ where: { isCurrent: true } });
      yearId = cur?.id;
    }
    const slots = await this.getStudentScheduleSlots(studentId, undefined, yearId);
    const bySubject = new Map<string, { subjectId: string; subjectName: string; minutes: number; sessionCount: number }>();
    for (const s of slots) {
      if (!s.timeSlot || s.timeSlot.isBreak) continue;
      const subj = s.subjectAssignment?.subject;
      if (!subj) continue;
      const mins = this.slotMinutes(s.timeSlot);
      const acc = bySubject.get(subj.id) || { subjectId: subj.id, subjectName: subj.name, minutes: 0, sessionCount: 0 };
      acc.minutes += mins; acc.sessionCount += 1;
      bySubject.set(subj.id, acc);
    }
    const round1 = (m: number) => Math.round((m / 60) * 10) / 10;
    const subjects = Array.from(bySubject.values())
      .map(v => ({ subjectId: v.subjectId, subjectName: v.subjectName, weeklyHours: round1(v.minutes), sessionCount: v.sessionCount }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
    const totalMinutes = Array.from(bySubject.values()).reduce((t, v) => t + v.minutes, 0);
    return { academicYearId: yearId ?? null, totalHours: round1(totalMinutes), subjects };
  }

  async getWeeklyHoursForUser(userId: string, academicYearId?: string) {
    const student = await this.studentRepository.findOne({ where: { user: { id: userId } } });
    if (!student) return { academicYearId: academicYearId ?? null, totalHours: 0, subjects: [] as any[] };
    return this.getStudentWeeklyHours(student.id, academicYearId);
  }

  async canTeacherAccessStudent(userId: string, studentId: string): Promise<boolean> {
    // Nota: los alias camelCase (classGroups/subjectTeacher/tutorTeacher) deben ir
    // entrecomillados en los fragmentos SQL crudos: Postgres pliega a minúsculas los
    // identificadores sin comillas y no coincide con el alias real generado por TypeORM.
    const count = await this.studentRepository
      .createQueryBuilder('student')
      .leftJoin('student.classGroups', 'classGroups')
      .leftJoin('subject_assignments', 'sa', 'sa."classGroupId" = "classGroups".id')
      .leftJoin('teachers', 'subjectTeacher', '"subjectTeacher".id = sa."teacherId"')
      .leftJoin('teachers', 'tutorTeacher', '"tutorTeacher".id = "classGroups"."tutorId"')
      .where('student.id = :studentId', { studentId })
      .andWhere('("subjectTeacher"."userId" = :userId OR "tutorTeacher"."userId" = :userId)', { userId })
      .getCount();
    return count > 0;
  }

  async getScheduleGridRooms(academicYearId: string) {
    const classrooms = await this.classroomRepository.find({
      where: { isActive: true },
      order: { name: 'ASC' },
    });
    const timeSlots = await this.timeSlotRepository.find({
      where: { isActive: true },
      order: { order: 'ASC' },
    });
    const sessions = await this.scheduleSessionRepository.find({
      where: { academicYear: { id: academicYearId }, isActive: true },
      relations: [
        'subjectAssignment', 'subjectAssignment.teacher', 'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile', 'subjectAssignment.subject',
        'subjectAssignment.classGroup', 'classroom', 'timeSlot', 'academicYear',
      ],
      order: { dayOfWeek: 'ASC', timeSlot: { order: 'ASC' } },
    });
    return { classrooms, timeSlots, sessions };
  }
}
