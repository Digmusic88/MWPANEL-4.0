import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  GoneException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Brackets, Between, In } from 'typeorm';
import { Classroom } from '../students/entities/classroom.entity';
import { TimeSlot } from '../students/entities/time-slot.entity';
import { ScheduleSession } from '../students/entities/schedule-session.entity';
import {
  AcademicCalendar,
  CalendarEventType,
} from '../students/entities/academic-calendar.entity';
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
import {
  academicDateOnly,
  todayAtSchool,
} from '../academic-organization/academic-date.util';
import { scheduleSessionOccursOnDate } from './schedule-occurrence.util';

type CalendarCancelledOccurrence = {
  eventId: string;
  date: string;
  type: CalendarEventType.HOLIDAY | CalendarEventType.NO_CLASSES;
  name: string;
};

type CalendarAwareScheduleSession = ScheduleSession & {
  calendarCancelledOccurrences?: CalendarCancelledOccurrence[];
};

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
    private readonly studentRepository: Repository<Student>
  ) {}

  private academicDate(value: unknown): string | null {
    try {
      return academicDateOnly(value);
    } catch {
      return null;
    }
  }

  private scheduleOccursOnDate(session: ScheduleSession, date: string): boolean {
    return scheduleSessionOccursOnDate(session, date);
  }

  private async applyAcademicCalendar(
    sessions: ScheduleSession[],
    excludeCancelledOneOff = false
  ): Promise<ScheduleSession[]> {
    if (!sessions.length) return sessions;

    const scoped = sessions.flatMap(session => {
      const academicYearId = session.academicYear?.id;
      const startDate = this.academicDate(session.startDate);
      const endDate = this.academicDate(session.endDate);
      return academicYearId && startDate && endDate
        ? [{ academicYearId, startDate, endDate }]
        : [];
    });
    if (!scoped.length) return sessions;

    const academicYearIds = [
      ...new Set(scoped.map(item => item.academicYearId)),
    ];
    const minDate = scoped.map(item => item.startDate).sort()[0];
    const maxDate = scoped
      .map(item => item.endDate)
      .sort()
      .slice(-1)[0];
    const calendarEvents = await this.academicCalendarRepository.find({
      where: {
        academicYear: { id: In(academicYearIds) },
        affectsClasses: true,
        isActive: true,
        type: In([CalendarEventType.HOLIDAY, CalendarEventType.NO_CLASSES]),
        date: Between(
          new Date(`${minDate}T00:00:00.000Z`),
          new Date(`${maxDate}T00:00:00.000Z`)
        ),
      },
      relations: ['academicYear'],
      order: { date: 'ASC' },
    });

    const calendarAware = sessions.map(session => {
      const cancellations = calendarEvents.flatMap(event => {
        const date = this.academicDate(event.date);
        const eventYearId = event.academicYear?.id;
        const blocksClasses =
          event.affectsClasses === true &&
          [CalendarEventType.HOLIDAY, CalendarEventType.NO_CLASSES].includes(
            event.type
          );
        if (
          !date ||
          !eventYearId ||
          eventYearId !== session.academicYear?.id ||
          !blocksClasses ||
          !this.scheduleOccursOnDate(session, date)
        ) {
          return [];
        }
        return [
          {
            eventId: event.id,
            date,
            type: event.type as
              | CalendarEventType.HOLIDAY
              | CalendarEventType.NO_CLASSES,
            name: event.name,
          },
        ];
      });
      if (cancellations.length) {
        (session as CalendarAwareScheduleSession).calendarCancelledOccurrences =
          cancellations;
      }
      return session;
    });

    if (!excludeCancelledOneOff) return calendarAware;
    return calendarAware.filter(
      session =>
        (session.recurrenceType || 'weekly') !== 'one_off' ||
        !(session as CalendarAwareScheduleSession).calendarCancelledOccurrences
          ?.length
    );
  }

  private async countSessionsUsingClassroom(
    classroomId: string
  ): Promise<number> {
    return this.scheduleSessionRepository.count({
      where: { classroom: { id: classroomId } },
    });
  }

  private async countSessionsUsingTimeSlot(
    timeSlotId: string
  ): Promise<number> {
    return this.scheduleSessionRepository.count({
      where: { timeSlot: { id: timeSlotId } },
    });
  }

  private resourceInUse(
    resourceType: 'classroom' | 'timeSlot',
    resourceName: string,
    sessionCount: number,
    operation: string
  ): never {
    throw new ConflictException({
      statusCode: 409,
      code: 'SCHEDULE_RESOURCE_IN_USE',
      message: `${resourceName} se utiliza en ${sessionCount} sesión${
        sessionCount === 1 ? '' : 'es'
      } de horario. No se puede ${operation} sin revisar antes su impacto.`,
      resourceType,
      sessionCount,
      canonicalRoute: '/admin/academic-organization',
    });
  }

  private retiredScheduleWriter(message: string): void {
    throw new GoneException({
      statusCode: 410,
      code: 'LEGACY_SCHEDULE_WRITER_RETIRED',
      message,
      canonicalRoute: '/admin/academic-organization',
      canonicalApi: '/academic-organization/sessions',
    });
  }

  private sameClockTime(left?: string, right?: string): boolean {
    if (left === undefined || right === undefined) return left === right;
    return left.slice(0, 5) === right.slice(0, 5);
  }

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

  async createClassroom(
    createClassroomDto: CreateClassroomDto
  ): Promise<Classroom> {
    const { preferredEducationalLevelId, ...classroomData } =
      createClassroomDto;

    // Check if code already exists
    const existingClassroom = await this.classroomRepository.findOne({
      where: { code: createClassroomDto.code },
    });

    if (existingClassroom) {
      throw new ConflictException(
        `Ya existe un aula con el código ${createClassroomDto.code}`
      );
    }

    const classroom = this.classroomRepository.create(classroomData);

    // Set educational level if provided
    if (preferredEducationalLevelId) {
      const educationalLevel = await this.educationalLevelRepository.findOne({
        where: { id: preferredEducationalLevelId },
      });
      if (!educationalLevel) {
        throw new NotFoundException(
          `Nivel educativo con ID ${preferredEducationalLevelId} no encontrado`
        );
      }
      classroom.preferredEducationalLevel = educationalLevel;
    }

    return this.classroomRepository.save(classroom);
  }

  async updateClassroom(
    id: string,
    updateClassroomDto: UpdateClassroomDto
  ): Promise<Classroom> {
    const classroom = await this.findOneClassroom(id);
    const { preferredEducationalLevelId, ...updateData } = updateClassroomDto;

    if (updateData.isActive === false && classroom.isActive !== false) {
      const sessionCount = await this.countSessionsUsingClassroom(id);
      if (sessionCount > 0) {
        this.resourceInUse(
          'classroom',
          `El aula «${classroom.name}»`,
          sessionCount,
          'desactivar'
        );
      }
    }

    // Check code uniqueness if being updated
    if (updateData.code && updateData.code !== classroom.code) {
      const existingClassroom = await this.classroomRepository.findOne({
        where: { code: updateData.code },
      });
      if (existingClassroom) {
        throw new ConflictException(
          `Ya existe un aula con el código ${updateData.code}`
        );
      }
    }

    // Update educational level if provided
    if (preferredEducationalLevelId) {
      const educationalLevel = await this.educationalLevelRepository.findOne({
        where: { id: preferredEducationalLevelId },
      });
      if (!educationalLevel) {
        throw new NotFoundException(
          `Nivel educativo con ID ${preferredEducationalLevelId} no encontrado`
        );
      }
      classroom.preferredEducationalLevel = educationalLevel;
    }

    Object.assign(classroom, updateData);
    return this.classroomRepository.save(classroom);
  }

  async removeClassroom(id: string): Promise<void> {
    const classroom = await this.findOneClassroom(id);

    // También cuentan las sesiones canceladas o históricas: conservan el contexto
    // académico y su FK no debe romperse mediante un borrado físico del aula.
    const sessionCount = await this.countSessionsUsingClassroom(id);
    if (sessionCount > 0) {
      this.resourceInUse(
        'classroom',
        `El aula «${classroom.name}»`,
        sessionCount,
        'eliminar'
      );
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

  async findTimeSlotsByEducationalLevel(
    educationalLevelId: string
  ): Promise<TimeSlot[]> {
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

  async createTimeSlot(
    createTimeSlotDto: CreateTimeSlotDto
  ): Promise<TimeSlot> {
    const { educationalLevelId, ...timeSlotData } = createTimeSlotDto;

    // Validate educational level exists
    const educationalLevel = await this.educationalLevelRepository.findOne({
      where: { id: educationalLevelId },
    });
    if (!educationalLevel) {
      throw new NotFoundException(
        `Nivel educativo con ID ${educationalLevelId} no encontrado`
      );
    }

    // Validate time format and logic
    if (timeSlotData.startTime >= timeSlotData.endTime) {
      throw new BadRequestException(
        'La hora de inicio debe ser anterior a la hora de fin'
      );
    }

    // Check for overlapping time slots in the same educational level
    const overlappingSlot = await this.timeSlotRepository
      .createQueryBuilder('timeSlot')
      .where('timeSlot.educationalLevel.id = :educationalLevelId', {
        educationalLevelId,
      })
      .andWhere('timeSlot.isActive = true')
      .andWhere(
        '(timeSlot.startTime < :endTime AND timeSlot.endTime > :startTime)',
        {
          startTime: timeSlotData.startTime,
          endTime: timeSlotData.endTime,
        }
      )
      .getOne();

    if (overlappingSlot) {
      throw new ConflictException(
        `Ya existe una franja horaria que se superpone: ${overlappingSlot.name}`
      );
    }

    const timeSlot = this.timeSlotRepository.create({
      ...timeSlotData,
      educationalLevel,
    });

    return this.timeSlotRepository.save(timeSlot);
  }

  async updateTimeSlot(
    id: string,
    updateTimeSlotDto: UpdateTimeSlotDto
  ): Promise<TimeSlot> {
    const timeSlot = await this.findOneTimeSlot(id);
    const { educationalLevelId, ...updateData } = updateTimeSlotDto;

    const intervalChanged =
      (updateData.startTime !== undefined &&
        !this.sameClockTime(updateData.startTime, timeSlot.startTime)) ||
      (updateData.endTime !== undefined &&
        !this.sameClockTime(updateData.endTime, timeSlot.endTime));
    const isDeactivating =
      updateData.isActive === false && timeSlot.isActive !== false;
    if (intervalChanged || isDeactivating) {
      const sessionCount = await this.countSessionsUsingTimeSlot(id);
      if (sessionCount > 0) {
        this.resourceInUse(
          'timeSlot',
          `La franja «${timeSlot.name}»`,
          sessionCount,
          intervalChanged ? 'cambiar su intervalo' : 'desactivar'
        );
      }
    }

    // Update educational level if provided
    if (educationalLevelId) {
      const educationalLevel = await this.educationalLevelRepository.findOne({
        where: { id: educationalLevelId },
      });
      if (!educationalLevel) {
        throw new NotFoundException(
          `Nivel educativo con ID ${educationalLevelId} no encontrado`
        );
      }
      timeSlot.educationalLevel = educationalLevel;
    }

    // Validate time logic if being updated
    const startTime = updateData.startTime || timeSlot.startTime;
    const endTime = updateData.endTime || timeSlot.endTime;
    if (startTime >= endTime) {
      throw new BadRequestException(
        'La hora de inicio debe ser anterior a la hora de fin'
      );
    }

    const targetEducationalLevelId =
      educationalLevelId || timeSlot.educationalLevel?.id;
    const remainsActive = updateData.isActive ?? timeSlot.isActive;
    if (
      (intervalChanged || educationalLevelId) &&
      remainsActive &&
      targetEducationalLevelId
    ) {
      const overlappingSlot = await this.timeSlotRepository
        .createQueryBuilder('timeSlot')
        .where('timeSlot.educationalLevel.id = :educationalLevelId', {
          educationalLevelId: targetEducationalLevelId,
        })
        .andWhere('timeSlot.id <> :id', { id })
        .andWhere('timeSlot.isActive = true')
        .andWhere(
          '(timeSlot.startTime < :endTime AND timeSlot.endTime > :startTime)',
          {
            startTime,
            endTime,
          }
        )
        .getOne();
      if (overlappingSlot) {
        throw new ConflictException(
          `Ya existe una franja horaria que se superpone: ${overlappingSlot.name}`
        );
      }
    }

    Object.assign(timeSlot, updateData);
    return this.timeSlotRepository.save(timeSlot);
  }

  async removeTimeSlot(id: string): Promise<void> {
    const timeSlot = await this.findOneTimeSlot(id);

    const sessionCount = await this.countSessionsUsingTimeSlot(id);
    if (sessionCount > 0) {
      this.resourceInUse(
        'timeSlot',
        `La franja «${timeSlot.name}»`,
        sessionCount,
        'eliminar'
      );
    }

    await this.timeSlotRepository.remove(timeSlot);
  }

  // ==================== SCHEDULE SESSIONS ====================

  async findAllScheduleSessions(): Promise<ScheduleSession[]> {
    const sessions = await this.scheduleSessionRepository.find({
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.subject',
        'subjectAssignment.subject.course',
        'subjectAssignment.classGroup',
        'classroom',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });
    return this.applyAcademicCalendar(sessions);
  }

  async findScheduleSessionsByTeacher(
    teacherId: string
  ): Promise<ScheduleSession[]> {
    const today = todayAtSchool();
    const sessions = await this.scheduleSessionRepository
      .createQueryBuilder('session')
      .leftJoinAndSelect('session.subjectAssignment', 'assignment')
      .leftJoinAndSelect('assignment.subject', 'subject')
      .leftJoinAndSelect('subject.course', 'course')
      .leftJoinAndSelect('assignment.classGroup', 'classGroup')
      .leftJoinAndSelect('session.classroom', 'classroom')
      .leftJoinAndSelect('session.timeSlot', 'timeSlot')
      .leftJoinAndSelect('session.academicYear', 'academicYear')
      .leftJoin(
        'subject_group_teachers',
        'groupTeacher',
        '"groupTeacher"."subjectAssignmentId" = assignment.id AND "groupTeacher".status = :teacherStatus AND "groupTeacher"."effectiveFrom" <= :today AND ("groupTeacher"."effectiveTo" IS NULL OR :today < "groupTeacher"."effectiveTo")',
        { teacherStatus: 'active', today }
      )
      .where('session."isActive" = true')
      .andWhere(`COALESCE(session.status, 'active') = :sessionStatus`, {
        sessionStatus: 'active',
      })
      .andWhere(
        `COALESCE(assignment."organizationStatus", 'legacy') IN (:...visibleGroupStatuses)`,
        {
          visibleGroupStatuses: ['legacy', 'active'],
        }
      )
      .andWhere('assignment."archivedAt" IS NULL')
      .andWhere('assignment."academicYearId" = "academicYear".id')
      .andWhere('"academicYear"."isCurrent" = true')
      .andWhere('"academicYear"."isArchived" = false')
      .andWhere(
        ':today BETWEEN "academicYear"."startDate" AND "academicYear"."endDate"',
        { today }
      )
      .andWhere(':today BETWEEN session."startDate" AND session."endDate"')
      .andWhere(
        ':today >= COALESCE(assignment."validFrom", "academicYear"."startDate")'
      )
      .andWhere(
        ':today <= COALESCE(assignment."validTo", "academicYear"."endDate")'
      )
      .andWhere(
        new Brackets(teacherScope => {
          teacherScope.where('"groupTeacher"."teacherId" = :teacherId').orWhere(
            new Brackets(legacyTeacherScope => {
              legacyTeacherScope
                .where('assignment."teacherId" = :teacherId')
                .andWhere(
                  'NOT EXISTS (SELECT 1 FROM subject_group_teachers canonical_teacher ' +
                    'WHERE canonical_teacher."subjectAssignmentId" = assignment.id)'
                );
            })
          );
        }),
        { teacherId }
      )
      .distinct(true)
      .orderBy('session."dayOfWeek"', 'ASC')
      .addOrderBy('session."startTime"', 'ASC')
      .getMany();
    return this.applyAcademicCalendar(sessions);
  }

  async findScheduleSessionsByTeacherUser(
    userId: string
  ): Promise<ScheduleSession[]> {
    const rows = await this.scheduleSessionRepository.manager.query(
      `SELECT id FROM teachers WHERE "userId" = $1`,
      [userId]
    );
    if (!rows[0]?.id) return [];
    const sessions = await this.findScheduleSessionsByTeacher(rows[0].id);
    return sessions.filter(
      session =>
        (session.recurrenceType || 'weekly') !== 'one_off' ||
        !(session as CalendarAwareScheduleSession).calendarCancelledOccurrences
          ?.length
    );
  }

  async findScheduleSessionsByClassGroup(
    classGroupId: string
  ): Promise<ScheduleSession[]> {
    const sessions = await this.scheduleSessionRepository.find({
      where: {
        subjectAssignment: { classGroup: { id: classGroupId } },
        isActive: true,
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.subject',
        'subjectAssignment.subject.course',
        'classroom',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });
    return this.applyAcademicCalendar(sessions);
  }

  async findScheduleSessionsForStudent(
    userId: string
  ): Promise<ScheduleSession[]> {
    const student = await this.studentRepository.findOne({
      where: { user: { id: userId } },
    });
    if (!student) return [];
    return this.findScheduleSessionsForStudentId(student.id);
  }

  async findScheduleSessionsForStudentId(
    studentId: string
  ): Promise<ScheduleSession[]> {
    const student = await this.studentRepository.findOne({
      where: { id: studentId },
      relations: ['classGroups'],
    });
    if (!student) return [];
    const classGroupIds = (student.classGroups || []).map(cg => cg.id);
    const today = todayAtSchool();

    const qb = this.scheduleSessionRepository
      .createQueryBuilder('session')
      .leftJoinAndSelect('session.subjectAssignment', 'assignment')
      .leftJoinAndSelect('assignment.teacher', 'teacher')
      .leftJoinAndSelect('teacher.user', 'teacherUser')
      .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
      .leftJoinAndSelect('assignment.subject', 'subject')
      .leftJoinAndSelect('subject.course', 'course')
      .leftJoinAndSelect('assignment.classGroup', 'classGroup')
      .leftJoinAndSelect('session.classroom', 'classroom')
      .leftJoinAndSelect('session.timeSlot', 'timeSlot')
      .leftJoinAndSelect('session.academicYear', 'academicYear')
      .where('session.isActive = :isActive', { isActive: true })
      .andWhere(`COALESCE(session.status, 'active') = :sessionStatus`, {
        sessionStatus: 'active',
      })
      .andWhere(
        `COALESCE(assignment."organizationStatus", 'legacy') IN (:...visibleGroupStatuses)`,
        {
          visibleGroupStatuses: ['legacy', 'active'],
        }
      )
      .andWhere('assignment."archivedAt" IS NULL')
      .andWhere('assignment."academicYearId" = "academicYear".id')
      .andWhere('"academicYear"."isCurrent" = true')
      .andWhere('"academicYear"."isArchived" = false')
      .andWhere(
        ':today BETWEEN "academicYear"."startDate" AND "academicYear"."endDate"',
        { today }
      )
      .andWhere(':today BETWEEN session."startDate" AND session."endDate"')
      .andWhere(
        ':today >= COALESCE(assignment."validFrom", "academicYear"."startDate")'
      )
      .andWhere(
        ':today <= COALESCE(assignment."validTo", "academicYear"."endDate")'
      )
      .andWhere(
        new Brackets(w => {
          w.where(
            'EXISTS (SELECT 1 FROM subject_group_memberships membership ' +
              'WHERE membership."subjectAssignmentId" = assignment.id ' +
              'AND membership."studentId" = :sid AND membership.status = :membershipStatus ' +
              'AND membership."effectiveFrom" <= :today ' +
              'AND (membership."effectiveTo" IS NULL OR :today < membership."effectiveTo"))'
          ).orWhere(
            new Brackets(w2 => {
              w2.where(
                'NOT EXISTS (SELECT 1 FROM subject_group_memberships canonical_membership ' +
                  'WHERE canonical_membership."subjectAssignmentId" = assignment.id)'
              ).andWhere(
                new Brackets(legacyMembership => {
                  legacyMembership
                    .where(
                      'EXISTS (SELECT 1 FROM subject_assignment_students sas ' +
                        'WHERE sas."subjectAssignmentId" = assignment.id AND sas."studentId" = :sid)'
                    )
                    .orWhere(
                      new Brackets(baseGroupMembership => {
                        baseGroupMembership.where(
                          'NOT EXISTS (SELECT 1 FROM subject_assignment_students sas2 ' +
                            'WHERE sas2."subjectAssignmentId" = assignment.id)'
                        );
                        if (classGroupIds.length) {
                          baseGroupMembership.andWhere(
                            'assignment."classGroupId" IN (:...cgids)',
                            {
                              cgids: classGroupIds,
                            }
                          );
                          baseGroupMembership.andWhere(
                            'NOT EXISTS (SELECT 1 FROM subject_assignment_students sx ' +
                              'JOIN subject_assignments ax ON ax.id = sx."subjectAssignmentId" ' +
                              'WHERE sx."studentId" = :sid AND ax."subjectId" = assignment."subjectId" ' +
                              'AND ax."academicYearId" = assignment."academicYearId")'
                          );
                        } else {
                          baseGroupMembership.andWhere('1 = 0');
                        }
                      })
                    );
                })
              );
            })
          );
        })
      )
      .setParameter('sid', student.id)
      .setParameter('today', today)
      .setParameter('membershipStatus', 'active')
      .orderBy('session.dayOfWeek', 'ASC')
      .addOrderBy('session.startTime', 'ASC');

    return this.applyAcademicCalendar(await qb.getMany(), true);
  }

  async findScheduleSessionsByClassroom(
    classroomId: string
  ): Promise<ScheduleSession[]> {
    const sessions = await this.scheduleSessionRepository.find({
      where: {
        classroom: { id: classroomId },
        isActive: true,
      },
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.subject',
        'subjectAssignment.subject.course',
        'subjectAssignment.classGroup',
        'timeSlot',
        'academicYear',
      ],
      order: { dayOfWeek: 'ASC', startTime: 'ASC' },
    });
    return this.applyAcademicCalendar(sessions);
  }

  async findScheduleSessionsByTeacherAndClassroom(
    teacherId: string,
    classroomId: string
  ): Promise<ScheduleSession[]> {
    const sessions = await this.findScheduleSessionsByTeacher(teacherId);
    return sessions.filter(session => session.classroom?.id === classroomId);
  }

  async createScheduleSession(
    createScheduleSessionDto: CreateScheduleSessionDto
  ): Promise<ScheduleSession> {
    this.retiredScheduleWriter(
      'La creación directa de sesiones se ha retirado. Use Organización académica.'
    );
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
      throw new NotFoundException(
        `Asignación de asignatura con ID ${subjectAssignmentId} no encontrada`
      );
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
      throw new NotFoundException(
        `Franja horaria con ID ${timeSlotId} no encontrada`
      );
    }

    const academicYear = await this.academicYearRepository.findOne({
      where: { id: academicYearId },
    });
    if (!academicYear) {
      throw new NotFoundException(
        `Año académico con ID ${academicYearId} no encontrado`
      );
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

  async updateScheduleSession(
    id: string,
    updateScheduleSessionDto: UpdateScheduleSessionDto
  ): Promise<ScheduleSession> {
    this.retiredScheduleWriter(
      'La edición directa de sesiones se ha retirado. Use Organización académica.'
    );
    const scheduleSession = await this.scheduleSessionRepository.findOne({
      where: { id },
      relations: ['subjectAssignment', 'classroom', 'timeSlot', 'academicYear'],
    });

    if (!scheduleSession) {
      throw new NotFoundException(
        `Sesión de horario con ID ${id} no encontrada`
      );
    }

    // Update referenced entities if IDs are provided
    if (updateScheduleSessionDto.subjectAssignmentId) {
      const subjectAssignment = await this.subjectAssignmentRepository.findOne({
        where: { id: updateScheduleSessionDto.subjectAssignmentId },
      });
      if (!subjectAssignment) {
        throw new NotFoundException(
          `Asignación de asignatura con ID ${updateScheduleSessionDto.subjectAssignmentId} no encontrada`
        );
      }
      scheduleSession.subjectAssignment = subjectAssignment;
    }

    if (updateScheduleSessionDto.classroomId) {
      const classroom = await this.classroomRepository.findOne({
        where: { id: updateScheduleSessionDto.classroomId },
      });
      if (!classroom) {
        throw new NotFoundException(
          `Aula con ID ${updateScheduleSessionDto.classroomId} no encontrada`
        );
      }
      scheduleSession.classroom = classroom;
    }

    if (updateScheduleSessionDto.timeSlotId) {
      const timeSlot = await this.timeSlotRepository.findOne({
        where: { id: updateScheduleSessionDto.timeSlotId },
      });
      if (!timeSlot) {
        throw new NotFoundException(
          `Franja horaria con ID ${updateScheduleSessionDto.timeSlotId} no encontrada`
        );
      }
      scheduleSession.timeSlot = timeSlot;
    }

    if (updateScheduleSessionDto.academicYearId) {
      const academicYear = await this.academicYearRepository.findOne({
        where: { id: updateScheduleSessionDto.academicYearId },
      });
      if (!academicYear) {
        throw new NotFoundException(
          `Año académico con ID ${updateScheduleSessionDto.academicYearId} no encontrado`
        );
      }
      scheduleSession.academicYear = academicYear;
    }

    // Update other fields (solo los definidos — evita pisar con undefined en PATCH parcial)
    if (updateScheduleSessionDto.dayOfWeek !== undefined)
      scheduleSession.dayOfWeek = updateScheduleSessionDto.dayOfWeek;
    if (updateScheduleSessionDto.startDate !== undefined)
      scheduleSession.startDate = updateScheduleSessionDto.startDate as any;
    if (updateScheduleSessionDto.endDate !== undefined)
      scheduleSession.endDate = updateScheduleSessionDto.endDate as any;
    if (updateScheduleSessionDto.isActive !== undefined)
      scheduleSession.isActive = updateScheduleSessionDto.isActive;
    if (updateScheduleSessionDto.notes !== undefined)
      scheduleSession.notes = updateScheduleSessionDto.notes;

    return this.scheduleSessionRepository.save(scheduleSession);
  }

  async removeScheduleSession(id: string): Promise<void> {
    this.retiredScheduleWriter(
      'Las sesiones no se borran físicamente. Cancélelas o archívelas desde Organización académica.'
    );
    const scheduleSession = await this.scheduleSessionRepository.findOne({
      where: { id },
    });

    if (!scheduleSession) {
      throw new NotFoundException(
        `Sesión de horario con ID ${id} no encontrada`
      );
    }

    await this.scheduleSessionRepository.remove(scheduleSession);
  }

  // ==================== GRID DATA (read-only, para rejilla editable) ====================

  async getScheduleGridByClassGroup(
    classGroupId: string,
    academicYearId: string
  ) {
    // Resolver el educationalLevel del grupo: class_group → course → cycle → educationalLevel
    const rows: Array<{ levelId: string }> =
      await this.scheduleSessionRepository.manager.query(
        `SELECT DISTINCT c.id AS "levelId"
       FROM class_groups cg
       JOIN class_group_courses cgc ON cgc."classGroupId" = cg.id
       JOIN courses co ON co.id = cgc."courseId"
       JOIN cycles cy ON cy.id = co."cycleId"
       JOIN educational_levels c ON c.id = cy."educationalLevelId"
       WHERE cg.id = $1
       LIMIT 1`,
        [classGroupId]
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

  async getStudentScheduleSlots(
    studentId: string,
    excludeAssignmentId?: string,
    academicYearId?: string
  ): Promise<ScheduleSession[]> {
    const student = await this.studentRepository.findOne({
      where: { id: studentId },
      relations: ['classGroups'],
    });
    if (!student) return [];
    const classGroupIds = (student.classGroups || []).map(cg => cg.id);
    const today = todayAtSchool();

    const qb = this.scheduleSessionRepository
      .createQueryBuilder('session')
      .leftJoinAndSelect('session.subjectAssignment', 'assignment')
      .leftJoinAndSelect('assignment.subject', 'subject')
      .leftJoinAndSelect('subject.course', 'course')
      .leftJoinAndSelect('session.timeSlot', 'timeSlot')
      .where('session.isActive = :active', { active: true });
    if (excludeAssignmentId) {
      qb.andWhere(
        'NOT EXISTS (SELECT 1 FROM subject_assignments axt WHERE axt.id = :exq ' +
          'AND axt."subjectId" = assignment."subjectId" AND axt."academicYearId" = assignment."academicYearId")',
        { exq: excludeAssignmentId }
      );
    }
    if (academicYearId) {
      qb.andWhere('"session"."academicYearId" = :ayid', {
        ayid: academicYearId,
      });
    }
    qb.andWhere(
      new Brackets(w => {
        w.where(
          'EXISTS (SELECT 1 FROM subject_group_memberships membership ' +
            'WHERE membership."subjectAssignmentId" = assignment.id ' +
            'AND membership."studentId" = :sid AND membership.status = :membershipStatus ' +
            'AND membership."effectiveFrom" <= :today ' +
            'AND (membership."effectiveTo" IS NULL OR :today < membership."effectiveTo"))'
        ).orWhere(
          new Brackets(w2 => {
            w2.where('assignment."teachingAssignmentId" IS NULL')
              .andWhere(
                `COALESCE(assignment."organizationStatus", 'legacy') = 'legacy'`
              )
              .andWhere(
                'NOT EXISTS (SELECT 1 FROM subject_group_memberships canonical_membership ' +
                  'WHERE canonical_membership."subjectAssignmentId" = assignment.id)'
              )
              .andWhere(
                new Brackets(legacyMembership => {
                  legacyMembership
                    .where(
                      'EXISTS (SELECT 1 FROM subject_assignment_students sas ' +
                        'WHERE sas."subjectAssignmentId" = assignment.id AND sas."studentId" = :sid)'
                    )
                    .orWhere(
                      new Brackets(baseGroupMembership => {
                        baseGroupMembership.where(
                          'NOT EXISTS (SELECT 1 FROM subject_assignment_students sas2 ' +
                            'WHERE sas2."subjectAssignmentId" = assignment.id)'
                        );
                        if (classGroupIds.length) {
                          baseGroupMembership
                            .andWhere(
                              'assignment."classGroupId" IN (:...cgids)',
                              { cgids: classGroupIds }
                            )
                            .andWhere(
                              'NOT EXISTS (SELECT 1 FROM subject_assignment_students sx ' +
                                'JOIN subject_assignments ax ON ax.id = sx."subjectAssignmentId" ' +
                                'WHERE sx."studentId" = :sid AND ax."subjectId" = assignment."subjectId" ' +
                                'AND ax."academicYearId" = assignment."academicYearId")'
                            );
                        } else {
                          baseGroupMembership.andWhere('1 = 0');
                        }
                      })
                    );
                })
              );
          })
        );
      })
    );
    qb.setParameter('sid', studentId)
      .setParameter('today', today)
      .setParameter('membershipStatus', 'active');
    return qb.getMany();
  }

  private sessionMinutes(session: ScheduleSession): number {
    // Canonical session interval; slot fallback only supports pre-migration
    // objects created by older tests/readers.
    const start = session.startTime || session.timeSlot?.startTime || '0:0:0';
    const end = session.endTime || session.timeSlot?.endTime || '0:0:0';
    const [sh, sm, ss = 0] = start.split(':').map(Number);
    const [eh, em, es = 0] = end.split(':').map(Number);
    return eh * 60 + em + es / 60 - (sh * 60 + sm + ss / 60);
  }

  async getStudentWeeklyHours(studentId: string, academicYearId?: string) {
    let yearId = academicYearId;
    if (!yearId) {
      const cur = await this.academicYearRepository.findOne({
        where: { isCurrent: true, isArchived: false },
      });
      yearId = cur?.id;
    }
    const slots = await this.getStudentScheduleSlots(
      studentId,
      undefined,
      yearId
    );
    const bySubject = new Map<
      string,
      {
        subjectId: string;
        subjectName: string;
        minutes: number;
        sessionCount: number;
      }
    >();
    for (const s of slots) {
      if (s.timeSlot?.isBreak) continue;
      const subj = s.subjectAssignment?.subject;
      if (!subj) continue;
      const mins = this.sessionMinutes(s);
      const acc = bySubject.get(subj.id) || {
        subjectId: subj.id,
        subjectName: subj.name,
        minutes: 0,
        sessionCount: 0,
      };
      acc.minutes += mins;
      acc.sessionCount += 1;
      bySubject.set(subj.id, acc);
    }
    const round1 = (m: number) => Math.round((m / 60) * 10) / 10;
    const subjects = Array.from(bySubject.values())
      .map(v => ({
        subjectId: v.subjectId,
        subjectName: v.subjectName,
        weeklyHours: round1(v.minutes),
        sessionCount: v.sessionCount,
      }))
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));
    const totalMinutes = Array.from(bySubject.values()).reduce(
      (t, v) => t + v.minutes,
      0
    );
    return {
      academicYearId: yearId ?? null,
      totalHours: round1(totalMinutes),
      subjects,
    };
  }

  async getWeeklyHoursForUser(userId: string, academicYearId?: string) {
    const student = await this.studentRepository.findOne({
      where: { user: { id: userId } },
    });
    if (!student)
      return {
        academicYearId: academicYearId ?? null,
        totalHours: 0,
        subjects: [] as any[],
      };
    return this.getStudentWeeklyHours(student.id, academicYearId);
  }

  async canTeacherAccessStudent(
    userId: string,
    studentId: string
  ): Promise<boolean> {
    // Nota: los alias camelCase (classGroups/subjectTeacher/tutorTeacher) deben ir
    // entrecomillados en los fragmentos SQL crudos: Postgres pliega a minúsculas los
    // identificadores sin comillas y no coincide con el alias real generado por TypeORM.
    const count = await this.studentRepository
      .createQueryBuilder('student')
      .leftJoin('student.classGroups', 'classGroups')
      .leftJoin(
        'subject_assignments',
        'sa',
        'sa."classGroupId" = "classGroups".id'
      )
      .leftJoin(
        'teachers',
        'subjectTeacher',
        '"subjectTeacher".id = sa."teacherId"'
      )
      .leftJoin(
        'teachers',
        'tutorTeacher',
        '"tutorTeacher".id = "classGroups"."tutorId"'
      )
      .where('student.id = :studentId', { studentId })
      .andWhere(
        '("subjectTeacher"."userId" = :userId OR "tutorTeacher"."userId" = :userId)',
        { userId }
      )
      .getCount();
    return count > 0;
  }

  async getScheduleGridRooms(
    academicYearId: string,
    teacherId?: string | null
  ) {
    const classrooms = await this.classroomRepository.find({
      where: { isActive: true },
      order: { name: 'ASC' },
    });
    const timeSlots = await this.timeSlotRepository.find({
      where: { isActive: true },
      order: { order: 'ASC' },
    });
    let sessions =
      teacherId === null
        ? []
        : teacherId
        ? (await this.findScheduleSessionsByTeacher(teacherId)).filter(
            session => session.academicYear?.id === academicYearId
          )
        : await this.scheduleSessionRepository.find({
            where: { academicYear: { id: academicYearId }, isActive: true },
            relations: [
              'subjectAssignment',
              'subjectAssignment.teacher',
              'subjectAssignment.teacher.user',
              'subjectAssignment.teacher.user.profile',
              'subjectAssignment.subject',
              'subjectAssignment.subject.course',
              'subjectAssignment.classGroup',
              'classroom',
              'timeSlot',
              'academicYear',
            ],
            order: { dayOfWeek: 'ASC', startTime: 'ASC' },
          });
    if (teacherId === undefined) {
      sessions = await this.applyAcademicCalendar(sessions);
    }
    return { classrooms, timeSlots, sessions };
  }
}
