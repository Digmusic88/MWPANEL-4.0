import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Repository,
  Between,
  IsNull,
  Not,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  EntityManager,
} from 'typeorm';
import {
  AttendanceRecord,
  AttendanceStatus,
} from './entities/attendance-record.entity';
import {
  AttendanceRequest,
  AttendanceRequestStatus,
  AttendanceRequestType,
} from './entities/attendance-request.entity';
import { Student } from '../students/entities/student.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { AcademicYear } from '../students/entities/academic-year.entity';
import { Family, FamilyStudent } from '../users/entities/family.entity';
import { CommunicationsService } from '../communications/communications.service';
import {
  MessageType,
  MessagePriority,
} from '../communications/entities/message.entity';
import {
  Notification,
  NotificationType,
  NotificationStatus,
} from '../communications/entities/notification.entity';
import { FamilyAlertsService } from '../families/services/family-alerts.service';
import { EmailService } from '../communications/services/email.service';
import { EmailTemplateType } from '../communications/entities/email-template.entity';
import { EmailPriority } from '../communications/entities/email-notification.entity';
import { PUBLIC_PLATFORM_URL } from '../../common/utils/platform-url';
import {
  CreateAttendanceRecordDto,
  UpdateAttendanceRecordDto,
  CreateAttendanceRequestDto,
  ReviewAttendanceRequestDto,
  BulkMarkPresentDto,
} from './dto';
import { academicDateOnly } from '../academic-organization/academic-date.util';
import { TeacherAccessService } from '../../common/teacher-access/teacher-access.service';
import { NotificationsGateway } from '../communications/gateways/notifications.gateway';
import { UnreadCounterService } from '../communications/services/unread-counter.service';

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    @InjectRepository(AttendanceRecord)
    private readonly attendanceRecordRepository: Repository<AttendanceRecord>,
    @InjectRepository(AttendanceRequest)
    private readonly attendanceRequestRepository: Repository<AttendanceRequest>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>,
    @InjectRepository(AcademicYear)
    private readonly academicYearRepository: Repository<AcademicYear>,
    @InjectRepository(Family)
    private readonly familyRepository: Repository<Family>,
    @InjectRepository(FamilyStudent)
    private readonly familyStudentRepository: Repository<FamilyStudent>,
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
    @Inject(forwardRef(() => CommunicationsService))
    private readonly communicationsService: CommunicationsService,
    @Inject(forwardRef(() => FamilyAlertsService))
    private readonly familyAlertsService: FamilyAlertsService,
    private readonly emailService: EmailService,
    private readonly teacherAccess: TeacherAccessService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly unreadCounterService: UnreadCounterService
  ) {}

  private normalizedAcademicDate(value: string | Date): string {
    try {
      return academicDateOnly(value);
    } catch {
      throw new BadRequestException('La fecha de asistencia no es válida');
    }
  }

  private dateValue(value: string | Date): Date {
    return new Date(`${this.normalizedAcademicDate(value)}T00:00:00.000Z`);
  }

  private async academicYearForDate(
    value: string | Date
  ): Promise<AcademicYear> {
    const date = this.dateValue(value);
    const academicYear = await this.academicYearRepository.findOne({
      where: {
        startDate: LessThanOrEqual(date),
        endDate: MoreThanOrEqual(date),
      },
      order: { startDate: 'DESC' },
    });
    if (!academicYear) {
      throw new BadRequestException(
        'La fecha no pertenece a ningún curso académico configurado'
      );
    }
    return academicYear;
  }

  private async requestedAcademicYear(
    academicYearId?: string
  ): Promise<AcademicYear> {
    const academicYear = await this.academicYearRepository.findOne({
      where: academicYearId
        ? { id: academicYearId }
        : { isCurrent: true, isArchived: false },
    });
    if (!academicYear) {
      throw new ConflictException(
        academicYearId
          ? 'El curso académico solicitado no existe'
          : 'No hay un curso académico activo'
      );
    }
    return academicYear;
  }

  private assertDateWithinYear(
    value: string | Date,
    academicYear: AcademicYear
  ): void {
    const date = this.normalizedAcademicDate(value);
    const start = this.normalizedAcademicDate(academicYear.startDate);
    const end = this.normalizedAcademicDate(academicYear.endDate);
    if (date < start || date > end) {
      throw new BadRequestException(
        `La fecha debe quedar dentro del curso ${academicYear.name}`
      );
    }
  }

  private assertTeacherCurrentYear(
    requestingUserRole: string | undefined,
    academicYear: AcademicYear
  ): void {
    if (
      requestingUserRole === UserRole.TEACHER &&
      (!academicYear.isCurrent || academicYear.isArchived)
    ) {
      throw new ForbiddenException(
        'El profesorado consulta la asistencia operativa del curso activo; el histórico queda en el expediente'
      );
    }
  }

  private async classGroupWithAcademicYear(
    classGroupId: string,
    relations: string[] = []
  ): Promise<ClassGroup> {
    const classGroup = await this.classGroupRepository.findOne({
      where: { id: classGroupId },
      relations: [...new Set(['academicYear', ...relations])],
    });
    if (!classGroup) {
      throw new NotFoundException('Grupo de clase no encontrado');
    }
    if (!classGroup.academicYear) {
      throw new ConflictException(
        'El grupo no tiene un curso académico asociado'
      );
    }
    return classGroup;
  }

  // ==================== ATTENDANCE RECORDS ====================

  async createAttendanceRecord(
    createDto: CreateAttendanceRecordDto,
    userId: string
  ): Promise<AttendanceRecord> {
    const { classGroupId, ...attendanceData } = createDto;
    const academicYear = classGroupId
      ? (await this.classGroupWithAcademicYear(classGroupId)).academicYear
      : await this.academicYearForDate(createDto.date);
    this.assertDateWithinYear(createDto.date, academicYear);
    // Verificar que el estudiante existe
    const student = await this.studentRepository.findOne({
      where: { id: createDto.studentId },
    });

    if (!student) {
      throw new NotFoundException('Estudiante no encontrado');
    }

    // Verificar si ya existe un registro para esa fecha
    const existingRecord = await this.attendanceRecordRepository.findOne({
      where: {
        studentId: createDto.studentId,
        date: new Date(createDto.date),
      },
    });

    if (existingRecord) {
      throw new BadRequestException(
        'Ya existe un registro de asistencia para este estudiante en esta fecha'
      );
    }

    const record = this.attendanceRecordRepository.create({
      ...attendanceData,
      date: new Date(createDto.date),
      academicYearId: academicYear.id,
      markedById: userId,
      markedAt: new Date(),
    });

    const savedRecord = await this.attendanceRecordRepository.save(record);

    // Generar notificaciones automáticas para familias si es ausencia o tardanza
    await this.triggerFamilyNotifications(
      createDto.studentId,
      createDto.status,
      new Date(createDto.date)
    );

    return savedRecord;
  }

  async updateAttendanceRecord(
    id: string,
    updateDto: UpdateAttendanceRecordDto,
    userId: string
  ): Promise<AttendanceRecord> {
    const record = await this.attendanceRecordRepository.findOne({
      where: { id },
      relations: ['student'],
    });

    if (!record) {
      throw new NotFoundException('Registro de asistencia no encontrado');
    }

    const previousStatus = record.status;
    // studentId, date y classGroupId son contexto/identidad, no campos
    // mutables de un registro ya creado.
    const {
      studentId: _studentId,
      date: _date,
      classGroupId: _classGroupId,
      ...mutableAttendanceData
    } = updateDto;
    Object.assign(record, mutableAttendanceData);
    record.markedById = userId;
    record.markedAt = new Date();

    const updatedRecord = await this.attendanceRecordRepository.save(record);

    // Generar notificaciones automáticas si el estado cambió a ausencia o tardanza
    if (updateDto.status && updateDto.status !== previousStatus) {
      await this.triggerFamilyNotifications(
        record.studentId,
        updateDto.status,
        record.date
      );
    }

    return updatedRecord;
  }

  async deleteAttendanceRecord(id: string): Promise<void> {
    const record = await this.attendanceRecordRepository.findOne({
      where: { id },
    });

    if (!record) {
      throw new NotFoundException('Registro de asistencia no encontrado');
    }

    await this.attendanceRecordRepository.remove(record);
  }

  /** RGPD: studentId del registro (para validar acceso del profesor en el controlador). */
  async getRecordStudentId(id: string): Promise<string | undefined> {
    return (await this.getRecordAccessContext(id))?.studentId;
  }

  async getRecordAccessContext(
    id: string
  ): Promise<
    { studentId: string; date: Date; academicYearId: string | null } | undefined
  > {
    const record = await this.attendanceRecordRepository.findOne({
      where: { id },
      select: ['studentId', 'date', 'academicYearId'],
    });
    return record
      ? {
          studentId: record.studentId,
          date: record.date,
          academicYearId: record.academicYearId,
        }
      : undefined;
  }

  /** RGPD: studentId de la solicitud (para validar acceso del profesor en el controlador). */
  async getRequestStudentId(id: string): Promise<string | undefined> {
    return (await this.getRequestAccessContext(id))?.studentId;
  }

  async getRequestAccessContext(
    id: string
  ): Promise<
    { studentId: string; classGroupId?: string | null; date: Date } | undefined
  > {
    const request = await this.attendanceRequestRepository.findOne({
      where: { id },
      select: ['studentId', 'classGroupId', 'date'],
    });
    return request
      ? {
          studentId: request.studentId,
          classGroupId: request.classGroupId,
          date: request.date,
        }
      : undefined;
  }

  async getAttendanceByGroup(
    classGroupId: string,
    date: string,
    allowedStudentIds?: string[]
  ): Promise<AttendanceRecord[]> {
    const classGroup = await this.classGroupWithAcademicYear(classGroupId, [
      'students',
      'students.user',
      'students.user.profile',
    ]);
    this.assertDateWithinYear(date, classGroup.academicYear);

    // Filtrar solo estudiantes activos
    const students = classGroup.students.filter(
      student =>
        student.user?.isActive === true &&
        (!allowedStudentIds || allowedStudentIds.includes(student.id))
    );

    const studentIds = students.map(s => s.id);

    // Obtener registros de asistencia para esos estudiantes en la fecha especificada
    const records = await this.attendanceRecordRepository.find({
      where: {
        studentId: In(studentIds),
        date: new Date(date),
        academicYearId: classGroup.academicYear.id,
      },
      relations: [
        'student',
        'student.user',
        'student.user.profile',
        'markedBy',
      ],
    });

    return records;
  }

  async getAttendanceByStudent(
    studentId: string,
    startDate?: string,
    endDate?: string,
    requestingUserId?: string,
    requestingUserRole?: string,
    academicYearId?: string
  ): Promise<AttendanceRecord[]> {
    // SECURITY CHECK: If requesting user is family, verify they have access to this student
    if (requestingUserRole === 'family' && requestingUserId) {
      const hasAccess = await this.verifyFamilyStudentAccess(
        requestingUserId,
        studentId
      );
      if (!hasAccess) {
        throw new ForbiddenException(
          'No tienes permisos para ver la asistencia de este estudiante'
        );
      }
    }

    // SECURITY CHECK: A student can only view their own attendance (fail-closed)
    if (requestingUserRole === 'student') {
      const student = await this.studentRepository.findOne({
        where: { id: studentId },
        relations: ['user'],
      });
      if (!student || student.user.id !== requestingUserId) {
        throw new ForbiddenException(
          'No tienes permisos para ver la asistencia de este estudiante'
        );
      }
    }

    const academicYear = await this.requestedAcademicYear(academicYearId);
    this.assertTeacherCurrentYear(requestingUserRole, academicYear);
    const where: any = {
      studentId,
      academicYearId: academicYear.id,
    };

    if (startDate && endDate) {
      where.date = Between(new Date(startDate), new Date(endDate));
    }

    return await this.attendanceRecordRepository.find({
      where,
      relations: ['markedBy', 'approvedRequest'],
      order: { date: 'DESC' },
    });
  }

  async bulkMarkPresent(
    bulkDto: BulkMarkPresentDto,
    userId: string
  ): Promise<{ created: number; skipped: number }> {
    const classGroup = await this.classGroupWithAcademicYear(
      bulkDto.classGroupId,
      ['students', 'students.user']
    );
    this.assertDateWithinYear(bulkDto.date, classGroup.academicYear);

    // Filtrar solo estudiantes activos
    const students = classGroup.students.filter(
      student => student.user?.isActive === true
    );

    const targetDate = new Date(bulkDto.date);
    let created = 0;
    let skipped = 0;

    for (const student of students) {
      // Saltar si está en la lista de exclusión
      if (bulkDto.excludeStudentIds?.includes(student.id)) {
        skipped++;
        continue;
      }

      // Verificar si ya existe un registro
      const existingRecord = await this.attendanceRecordRepository.findOne({
        where: {
          studentId: student.id,
          date: targetDate,
        },
      });

      if (existingRecord) {
        skipped++;
        continue;
      }

      // Crear registro como presente
      const record = this.attendanceRecordRepository.create({
        studentId: student.id,
        date: targetDate,
        academicYearId: classGroup.academicYear.id,
        status: AttendanceStatus.PRESENT,
        markedById: userId,
        markedAt: new Date(),
      });

      await this.attendanceRecordRepository.save(record);
      created++;
    }

    return { created, skipped };
  }

  // ==================== ATTENDANCE REQUESTS ====================

  private async getAttendanceRequestClassGroupIds(
    studentId: string,
    requestDate: string | Date
  ): Promise<string[]> {
    const date = this.normalizedAcademicDate(requestDate);
    const rows: Array<{ id: string }> = await this.classGroupRepository.query(
      `SELECT DISTINCT class_group.id
         FROM class_students membership
         JOIN class_groups class_group ON class_group.id = membership."classId"
         JOIN academic_years academic_year
           ON academic_year.id = class_group."academicYearId"
        WHERE membership."studentId" = $1
          AND $2::date BETWEEN academic_year."startDate" AND academic_year."endDate"
        ORDER BY class_group.id`,
      [studentId, date]
    );
    return rows.map(row => row.id);
  }

  private async getAttendanceRequestRecipientUserIds(
    request: Pick<AttendanceRequest, 'studentId' | 'classGroupId' | 'date'>
  ): Promise<Array<{ classGroupId: string; userId: string }>> {
    const classGroupIds = request.classGroupId
      ? [request.classGroupId]
      : await this.getAttendanceRequestClassGroupIds(
          request.studentId,
          request.date
        );
    // Un histórico sin grupo explícito solo se enruta cuando puede
    // reconstruirse de forma inequívoca. Nunca se amplía por curso compartido.
    if (!request.classGroupId && classGroupIds.length !== 1) return [];
    const routed = await Promise.all(
      classGroupIds.map(async classGroupId => ({
        classGroupId,
        userIds: await this.teacherAccess.getAttendanceRequestReviewerUserIds(
          classGroupId,
          request.date
        ),
      }))
    );
    const unique = new Map<string, { classGroupId: string; userId: string }>();
    for (const route of routed) {
      for (const userId of route.userIds) {
        if (!unique.has(userId)) {
          unique.set(userId, { classGroupId: route.classGroupId, userId });
        }
      }
    }
    return [...unique.values()];
  }

  async createAttendanceRequest(
    createDto: CreateAttendanceRequestDto,
    userId: string
  ): Promise<AttendanceRequest> {
    // Verificar que el usuario puede crear solicitudes para este estudiante
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (![UserRole.ADMIN, UserRole.FAMILY].includes(user.role)) {
      throw new ForbiddenException(
        'Solo las familias y administración pueden crear solicitudes de justificación'
      );
    }

    const requestAcademicYear = await this.academicYearForDate(createDto.date);
    if (!requestAcademicYear.isCurrent || requestAcademicYear.isArchived) {
      throw new ConflictException(
        'El curso académico está cerrado para nuevas solicitudes de asistencia'
      );
    }

    // Si es familia, verificar que el estudiante está relacionado
    if (user.role === UserRole.FAMILY) {
      const familyRelation = await this.familyStudentRepository.findOne({
        where: {
          family: { primaryContact: { id: userId } },
          student: { id: createDto.studentId },
        },
        relations: [
          'family',
          'family.primaryContact',
          'family.secondaryContact',
          'student',
        ],
      });

      // También verificar si es contacto secundario
      const familyRelationSecondary = !familyRelation
        ? await this.familyStudentRepository.findOne({
            where: {
              family: { secondaryContact: { id: userId } },
              student: { id: createDto.studentId },
            },
            relations: [
              'family',
              'family.primaryContact',
              'family.secondaryContact',
              'student',
            ],
          })
        : null;

      if (!familyRelation && !familyRelationSecondary) {
        throw new ForbiddenException(
          'No tienes permisos para crear solicitudes para este estudiante'
        );
      }
    }

    // Verificar que no haya una solicitud pendiente para la misma fecha
    const existingRequest = await this.attendanceRequestRepository.findOne({
      where: {
        studentId: createDto.studentId,
        date: new Date(createDto.date),
        status: AttendanceRequestStatus.PENDING,
      },
    });

    if (existingRequest) {
      throw new BadRequestException(
        'Ya existe una solicitud pendiente para esta fecha'
      );
    }

    // Validar fechas (no permitir fechas muy pasadas o muy futuras)
    const requestDate = new Date(createDto.date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const daysDiff = Math.floor(
      (requestDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
    );

    // Permitir justificar ausencias YA anotadas aunque sean antiguas (>7 días):
    // solo si existe un registro ABSENT real para ese alumno+fecha.
    let isJustifyingExistingAbsence = false;
    if (createDto.type === AttendanceRequestType.ABSENCE) {
      const existingAbsence = await this.attendanceRecordRepository.findOne({
        where: {
          studentId: createDto.studentId,
          date: requestDate,
          status: AttendanceStatus.ABSENT,
        },
      });
      isJustifyingExistingAbsence = !!existingAbsence;
    }

    if (daysDiff < -7 && !isJustifyingExistingAbsence) {
      throw new BadRequestException(
        'No se pueden crear solicitudes para fechas de más de 7 días atrás'
      );
    }

    if (daysDiff > 30) {
      throw new BadRequestException(
        'No se pueden crear solicitudes para fechas de más de 30 días en el futuro'
      );
    }

    const matchingClassGroupIds = await this.getAttendanceRequestClassGroupIds(
      createDto.studentId,
      requestDate
    );
    if (matchingClassGroupIds.length === 0) {
      throw new BadRequestException(
        'El alumno no pertenece a ningún grupo en la fecha de la solicitud'
      );
    }
    if (
      createDto.classGroupId &&
      !matchingClassGroupIds.includes(createDto.classGroupId)
    ) {
      throw new ForbiddenException(
        'El alumno no pertenece al grupo indicado en esa fecha'
      );
    }
    if (!createDto.classGroupId && matchingClassGroupIds.length > 1) {
      throw new ConflictException(
        'Debe seleccionar el grupo concreto al que corresponde la solicitud'
      );
    }
    const classGroupId = createDto.classGroupId || matchingClassGroupIds[0];

    const request = this.attendanceRequestRepository.create({
      ...createDto,
      classGroupId,
      date: requestDate,
      requestedById: userId,
    });

    const savedRequest = await this.attendanceRequestRepository.save(request);
    try {
      await this.notifyTeachersDirectly(savedRequest.id);
    } catch (error) {
      this.logger.warn(
        `No se pudo crear el mensaje de resolución de asistencia: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      // No bloqueamos la operación principal si falla la notificación
    }

    // Crear el aviso compartido para tutor y profesor de primera sesión.
    try {
      await this.createAttendanceInAppNotification(savedRequest);
    } catch (error) {
      // No bloqueamos la operación principal si falla la notificación
    }

    return savedRequest;
  }

  async reviewAttendanceRequest(
    id: string,
    reviewDto: ReviewAttendanceRequestDto,
    userId: string
  ): Promise<AttendanceRequest> {
    const resolution =
      await this.attendanceRequestRepository.manager.transaction(
        async manager => {
          const requestRepository = manager.getRepository(AttendanceRequest);
          const request = await requestRepository.findOne({
            where: { id },
            relations: ['student', 'student.classGroups', 'requestedBy'],
            lock: { mode: 'pessimistic_write' },
          });

          if (!request) {
            throw new NotFoundException('Solicitud no encontrada');
          }

          const requestDate = this.dateValue(request.date);
          const requestAcademicYear = await manager
            .getRepository(AcademicYear)
            .findOne({
              where: {
                startDate: LessThanOrEqual(requestDate),
                endDate: MoreThanOrEqual(requestDate),
              },
              order: { startDate: 'DESC' },
            });
          if (
            !requestAcademicYear?.isCurrent ||
            requestAcademicYear.isArchived
          ) {
            throw new ConflictException(
              'El curso académico está cerrado y la solicitud solo puede consultarse'
            );
          }

          if (request.status !== AttendanceRequestStatus.PENDING) {
            throw new ConflictException(
              'La solicitud ya ha sido resuelta por el tutor o el profesor de primera hora'
            );
          }

          request.status = reviewDto.status;
          request.reviewNote = reviewDto.reviewNote;
          request.reviewedById = userId;
          request.reviewedAt = new Date();

          const saved = await requestRepository.save(request);
          if (reviewDto.status === AttendanceRequestStatus.APPROVED) {
            await this.applyApprovedRequest(
              request,
              userId,
              manager,
              requestAcademicYear
            );
          }

          // El aviso es compartido: la primera respuesta lo retira de todos los
          // destinatarios dentro de la misma transacción que resuelve la petición.
          const notificationRepository = manager.getRepository(Notification);
          const notificationRecipients: Array<{ userId: string }> =
            await notificationRepository
              .createQueryBuilder('notification')
              .select('DISTINCT notification."userId"', 'userId')
              .where('notification."relatedResourceId" = :id', { id })
              .andWhere('notification."relatedResourceType" = :type', {
                type: 'attendance_request',
              })
              .getRawMany();

          await notificationRepository
            .createQueryBuilder()
            .update(Notification)
            .set({
              status: NotificationStatus.DISMISSED,
              dismissedAt: new Date(),
            })
            .where('"relatedResourceId" = :id', { id })
            .andWhere('"relatedResourceType" = :type', {
              type: 'attendance_request',
            })
            .andWhere('status <> :dismissed', {
              dismissed: NotificationStatus.DISMISSED,
            })
            .execute();

          return {
            request: saved,
            recipientUserIds: notificationRecipients.map(row => row.userId),
          };
        }
      );

    const updatedRequest = resolution.request;

    // La resolución ya está confirmada. Sincronizamos los dos timbres y las
    // vistas abiertas para que el aviso desaparezca en el acto en ambos lados.
    try {
      const badgeResults = await Promise.allSettled(
        resolution.recipientUserIds.map(async recipientUserId => {
          const badges = await this.unreadCounterService.recalculate(
            recipientUserId
          );
          this.notificationsGateway.sendBadgeUpdate(recipientUserId, badges);
        })
      );
      const failedBadgeUpdates = badgeResults.filter(
        result => result.status === 'rejected'
      ).length;
      if (failedBadgeUpdates > 0) {
        this.logger.warn(
          `No se pudieron recalcular ${failedBadgeUpdates} contadores tras resolver la solicitud ${updatedRequest.id}`
        );
      }
      this.notificationsGateway.sendAcademicUpdate(
        resolution.recipientUserIds,
        {
          entityType: 'attendance_request',
          entityId: updatedRequest.id,
          action: 'resolved',
          effectiveAt: this.normalizedAcademicDate(updatedRequest.date),
          correlationId: updatedRequest.id,
        }
      );
    } catch (error) {
      this.logger.warn(
        `La solicitud ${
          updatedRequest.id
        } se resolvió, pero no se pudo sincronizar algún aviso en tiempo real: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    // Enviar notificación a la familia sobre el resultado de la revisión
    await this.sendAttendanceReviewNotification(updatedRequest, userId);
    try {
      await this.notifyFamilyRequestReviewed(updatedRequest.id, userId);
    } catch (error) {
      // No bloqueamos la operación principal si falla la notificación
    }

    return updatedRequest;
  }

  private async applyApprovedRequest(
    request: AttendanceRequest,
    userId: string,
    manager: EntityManager,
    academicYear: AcademicYear
  ): Promise<void> {
    const attendanceRecordRepository = manager.getRepository(AttendanceRecord);
    // Buscar si ya existe un registro para esa fecha
    let record = await attendanceRecordRepository.findOne({
      where: {
        studentId: request.studentId,
        date: request.date,
      },
    });

    // Determinar el estado según el tipo de solicitud
    let status: AttendanceStatus;
    switch (request.type) {
      case AttendanceRequestType.ABSENCE:
        status = AttendanceStatus.JUSTIFIED_ABSENCE;
        break;
      case AttendanceRequestType.LATE_ARRIVAL:
        status = AttendanceStatus.LATE;
        break;
      case AttendanceRequestType.EARLY_DEPARTURE:
        status = AttendanceStatus.EARLY_DEPARTURE;
        break;
    }

    if (record) {
      // Actualizar registro existente
      record.status = status;
      record.justification = request.reason;
      record.approvedRequestId = request.id;
      record.markedById = userId;
      record.markedAt = new Date();
      record.academicYearId = academicYear.id;

      if (request.expectedArrivalTime) {
        record.arrivalTime = request.expectedArrivalTime;
      }

      if (request.expectedDepartureTime) {
        record.departureTime = request.expectedDepartureTime;
      }
    } else {
      // Crear nuevo registro
      record = attendanceRecordRepository.create({
        studentId: request.studentId,
        date: request.date,
        academicYearId: academicYear.id,
        status,
        justification: request.reason,
        approvedRequestId: request.id,
        markedById: userId,
        markedAt: new Date(),
        arrivalTime: request.expectedArrivalTime,
        departureTime: request.expectedDepartureTime,
      });
    }

    await attendanceRecordRepository.save(record);
  }

  async getRequestsByStudent(
    studentId: string,
    status?: AttendanceRequestStatus,
    requestingUserId?: string,
    requestingUserRole?: string,
    academicYearId?: string
  ): Promise<AttendanceRequest[]> {
    // SECURITY CHECK: If requesting user is family, verify they have access to this student
    if (requestingUserRole === 'family' && requestingUserId) {
      const hasAccess = await this.verifyFamilyStudentAccess(
        requestingUserId,
        studentId
      );
      if (!hasAccess) {
        throw new ForbiddenException(
          'No tienes permisos para ver las solicitudes de este estudiante'
        );
      }
    }

    // SECURITY CHECK: A student can only view their own requests (fail-closed)
    if (requestingUserRole === 'student') {
      const student = await this.studentRepository.findOne({
        where: { id: studentId },
        relations: ['user'],
      });
      if (!student || student.user.id !== requestingUserId) {
        throw new ForbiddenException(
          'No tienes permisos para ver las solicitudes de este estudiante'
        );
      }
    }

    const academicYear = await this.requestedAcademicYear(academicYearId);
    this.assertTeacherCurrentYear(requestingUserRole, academicYear);
    const where: any = {
      studentId,
      date: Between(academicYear.startDate, academicYear.endDate),
    };

    if (status) {
      where.status = status;
    }

    return await this.attendanceRequestRepository.find({
      where,
      relations: ['requestedBy', 'reviewedBy'],
      order: { createdAt: 'DESC' },
    });
  }

  async getPendingRequestsByGroup(
    classGroupId: string,
    allowedStudentIds?: string[],
    reviewerUserId?: string
  ): Promise<AttendanceRequest[]> {
    const classGroup = await this.classGroupWithAcademicYear(classGroupId, [
      'students',
      'students.user',
    ]);

    // Filtrar solo estudiantes activos
    const activeStudents = classGroup.students.filter(
      student =>
        student.user?.isActive === true &&
        (!allowedStudentIds || allowedStudentIds.includes(student.id))
    );
    const studentIds = activeStudents.map(s => s.id);

    const requests = await this.attendanceRequestRepository.find({
      where: {
        classGroupId,
        studentId: In(studentIds),
        status: AttendanceRequestStatus.PENDING,
        date: Between(
          classGroup.academicYear.startDate,
          classGroup.academicYear.endDate
        ),
      },
      relations: [
        'student',
        'student.user',
        'student.user.profile',
        'requestedBy',
      ],
      order: { createdAt: 'ASC' },
    });
    if (!reviewerUserId) return requests;
    const decisions = await Promise.all(
      requests.map(request =>
        this.teacherAccess.canTeacherReviewAttendanceRequest(
          reviewerUserId,
          classGroupId,
          request.studentId,
          request.date
        )
      )
    );
    return requests.filter((_request, index) => decisions[index]);
  }

  async getPendingRequestsForReviewer(
    reviewerUserId: string
  ): Promise<AttendanceRequest[]> {
    const classGroupIds = await this.teacherAccess.getAccessibleClassGroupIds(
      reviewerUserId
    );
    const grouped = await Promise.all(
      classGroupIds.map(classGroupId =>
        this.getPendingRequestsByGroup(classGroupId, undefined, reviewerUserId)
      )
    );
    const unique = new Map<string, AttendanceRequest>();
    for (const request of grouped.flat()) unique.set(request.id, request);
    return [...unique.values()].sort(
      (left, right) =>
        new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
    );
  }

  async getRequestsByUser(
    userId: string,
    academicYearId?: string
  ): Promise<AttendanceRequest[]> {
    const academicYear = await this.requestedAcademicYear(academicYearId);
    return await this.attendanceRequestRepository.find({
      where: {
        requestedById: userId,
        date: Between(academicYear.startDate, academicYear.endDate),
      },
      relations: [
        'student',
        'student.user',
        'student.user.profile',
        'reviewedBy',
      ],
      order: { createdAt: 'DESC' },
    });
  }

  // ==================== STATISTICS ====================

  async getAttendanceStats(
    classGroupId: string,
    startDate: string,
    endDate: string,
    allowedStudentIds?: string[]
  ): Promise<any> {
    const classGroup = await this.classGroupWithAcademicYear(classGroupId, [
      'students',
      'students.user',
      'students.user.profile',
    ]);
    this.assertDateWithinYear(startDate, classGroup.academicYear);
    this.assertDateWithinYear(endDate, classGroup.academicYear);
    if (
      this.normalizedAcademicDate(startDate) >
      this.normalizedAcademicDate(endDate)
    ) {
      throw new BadRequestException(
        'La fecha inicial no puede ser posterior a la fecha final'
      );
    }

    // Filtrar solo estudiantes activos
    const students = classGroup.students.filter(
      student =>
        student.user?.isActive === true &&
        (!allowedStudentIds || allowedStudentIds.includes(student.id))
    );
    const stats = [];

    for (const student of students) {
      const records = await this.attendanceRecordRepository.find({
        where: {
          studentId: student.id,
          date: Between(new Date(startDate), new Date(endDate)),
          academicYearId: classGroup.academicYear.id,
        },
      });

      // Defensive programming for student name generation
      const profile = student.user?.profile;
      const firstName = profile?.firstName || '';
      const lastName = profile?.lastName || '';
      const fullName = profile?.fullName || '';
      const email = student.user?.email || '';

      let studentName = 'Estudiante sin nombre';

      if (firstName && lastName) {
        studentName = `${firstName} ${lastName}`;
      } else if (fullName) {
        studentName = fullName;
      } else if (firstName) {
        studentName = firstName;
      } else if (lastName) {
        studentName = lastName;
      } else if (email) {
        studentName = email;
      } else {
        studentName = `Estudiante ${student.id}`;
      }

      const present = records.filter(
        r => r.status === AttendanceStatus.PRESENT
      ).length;
      const absent = records.filter(
        r => r.status === AttendanceStatus.ABSENT
      ).length;
      const late = records.filter(
        r => r.status === AttendanceStatus.LATE
      ).length;
      const justifiedLate = records.filter(
        r => r.status === AttendanceStatus.JUSTIFIED_LATE
      ).length;
      const earlyDeparture = records.filter(
        r => r.status === AttendanceStatus.EARLY_DEPARTURE
      ).length;
      const justifiedAbsence = records.filter(
        r => r.status === AttendanceStatus.JUSTIFIED_ABSENCE
      ).length;
      const totalDays = records.length;

      // Attendance rate — política LOMLOE (igual que el boletín): retrasos y salidas
      // anticipadas cuentan como asistencia; solo restan faltas (injustificadas + justificadas).
      const attendanceRate =
        totalDays > 0
          ? Math.round(
              ((totalDays - absent - justifiedAbsence) / totalDays) * 100
            )
          : 0;

      const studentStats = {
        student: {
          id: student.id,
          name: studentName,
        },
        present,
        absent,
        late,
        justifiedLate,
        earlyDeparture,
        justifiedAbsence,
        totalDays,
        attendanceRate,
      };

      stats.push(studentStats);
    }

    return stats;
  }

  async getStudentAttendanceStats(
    studentId: string,
    days: number = 30,
    requestingUserId?: string,
    requestingUserRole?: string,
    academicYearId?: string
  ): Promise<any> {
    // Verify access permissions
    if (requestingUserRole === 'student') {
      // Students can only see their own stats
      const student = await this.studentRepository.findOne({
        where: { id: studentId },
        relations: ['user'],
      });
      if (!student || student.user.id !== requestingUserId) {
        throw new ForbiddenException(
          'No tienes permisos para ver esta información'
        );
      }
    } else if (requestingUserRole === 'family') {
      // Families can only see their children's stats
      const family = await this.familyRepository.findOne({
        where: [
          { primaryContact: { id: requestingUserId } },
          { secondaryContact: { id: requestingUserId } },
        ],
      });
      if (!family) {
        throw new ForbiddenException('Familia no encontrada');
      }

      // Verify student is child of this family
      const familyStudent = await this.familyStudentRepository.findOne({
        where: {
          family: { id: family.id },
          student: { id: studentId },
        },
      });
      if (!familyStudent) {
        throw new ForbiddenException(
          'No tienes permisos para ver la información de este estudiante'
        );
      }
    }

    const academicYear = await this.requestedAcademicYear(academicYearId);
    this.assertTeacherCurrentYear(requestingUserRole, academicYear);
    const where: any = {
      studentId,
      academicYearId: academicYear.id,
    };

    if (academicYearId) {
      // Año concreto: estadísticas de TODO el año (no la ventana de días)
    } else {
      // Sin año: comportamiento por ventana de últimos `days` días
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      where.date = Between(startDate, new Date());
    }

    const records = await this.attendanceRecordRepository.find({
      where,
      order: { date: 'DESC' },
    });

    const presentDays = records.filter(
      r =>
        r.status === AttendanceStatus.PRESENT ||
        r.status === AttendanceStatus.LATE ||
        r.status === AttendanceStatus.JUSTIFIED_LATE
    ).length;
    const absentDays = records.filter(
      r => r.status === AttendanceStatus.ABSENT
    ).length;
    const lateDays = records.filter(
      r => r.status === AttendanceStatus.LATE
    ).length;
    const justifiedLateDays = records.filter(
      r => r.status === AttendanceStatus.JUSTIFIED_LATE
    ).length;
    const justifiedAbsences = records.filter(
      r => r.status === AttendanceStatus.JUSTIFIED_ABSENCE
    ).length;
    const totalDays = records.length;

    // Política LOMLOE (igual que el boletín): retrasos y salidas anticipadas cuentan como
    // asistencia; solo restan faltas (injustificadas + justificadas).
    const attendanceRate =
      totalDays > 0
        ? Math.round(
            ((totalDays - absentDays - justifiedAbsences) / totalDays) * 100
          )
        : 0;
    const punctualityRate =
      totalDays > 0
        ? Math.round(((presentDays - lateDays) / totalDays) * 100)
        : 0;

    return {
      studentId,
      period: `${days} días`,
      stats: {
        totalDays,
        presentDays,
        absentDays,
        lateDays,
        justifiedLateDays,
        justifiedAbsences,
        attendanceRate,
        punctualityRate,
        attendanceDays: `${presentDays}/${totalDays}`,
      },
      recentRecords: records.slice(0, 10).map(record => ({
        date: record.date,
        status: record.status,
        justification: record.justification,
        markedBy: record.markedById,
      })),
    };
  }

  // ==================== NOTIFICATIONS ====================

  private async sendAttendanceReviewNotification(
    request: AttendanceRequest,
    reviewerUserId: string
  ): Promise<void> {
    try {
      // Cargar información completa del request si no está cargada
      const fullRequest = await this.attendanceRequestRepository.findOne({
        where: { id: request.id },
        relations: [
          'student',
          'student.user',
          'student.user.profile',
          'requestedBy',
          'reviewedBy',
        ],
      });

      if (!fullRequest) return;

      const studentName = `${fullRequest.student.user.profile.firstName} ${fullRequest.student.user.profile.lastName}`;
      const reviewerName = fullRequest.reviewedBy
        ? `${fullRequest.reviewedBy.profile?.firstName || ''} ${
            fullRequest.reviewedBy.profile?.lastName || ''
          }`
        : 'el profesor';

      let subject: string;
      let content: string;
      let priority = MessagePriority.NORMAL;

      if (request.status === AttendanceRequestStatus.APPROVED) {
        subject = `✅ Solicitud de asistencia aprobada - ${studentName}`;
        content = `La solicitud de ${this.getRequestTypeText(
          request.type
        )} para ${studentName} el día ${request.date.toLocaleDateString()} ha sido APROBADA por ${reviewerName}.`;

        if (request.reviewNote) {
          content += `\n\nNota del profesor: ${request.reviewNote}`;
        }
      } else {
        subject = `❌ Solicitud de asistencia rechazada - ${studentName}`;
        content = `La solicitud de ${this.getRequestTypeText(
          request.type
        )} para ${studentName} el día ${request.date.toLocaleDateString()} ha sido RECHAZADA por ${reviewerName}.`;
        priority = MessagePriority.HIGH;

        if (request.reviewNote) {
          content += `\n\nMotivo: ${request.reviewNote}`;
        }
      }

      // Crear mensaje de notificación
      await this.communicationsService.createMessage(reviewerUserId, {
        type: MessageType.NOTIFICATION,
        subject,
        content,
        priority,
        recipientId: fullRequest.requestedById,
        relatedStudentId: fullRequest.studentId,
        attendanceRequestId: fullRequest.id,
      });
    } catch (error) {}
  }

  private getRequestTypeText(type: AttendanceRequestType): string {
    switch (type) {
      case AttendanceRequestType.ABSENCE:
        return 'ausencia';
      case AttendanceRequestType.LATE_ARRIVAL:
        return 'retraso';
      case AttendanceRequestType.EARLY_DEPARTURE:
        return 'salida anticipada';
      default:
        return 'asistencia';
    }
  }

  // ==================== FAMILY-SPECIFIC METHODS ====================

  /**
   * Get all children (students) belonging to a specific family user
   * @param familyUserId - The ID of the family user
   * @returns Promise<Student[]> - Array of students belonging to this family
   */
  async getFamilyChildren(familyUserId: string): Promise<any[]> {
    try {
      // Find all family-student relationships where the user is either primary or secondary contact
      const familyRelations = await this.familyStudentRepository.find({
        where: [
          // Check if family user is primary contact
          {
            family: { primaryContact: { id: familyUserId } },
          },
          // Check if family user is secondary contact
          {
            family: { secondaryContact: { id: familyUserId } },
          },
        ],
        relations: [
          'student',
          'student.user',
          'student.user.profile',
          'student.classGroups',
          'student.classGroups.academicYear',
        ],
      });

      // Extract students and format response - ONLY show their own children (PROTECCIÓN DE DATOS)
      const children = familyRelations.map(relation => ({
        id: relation.student.id,
        name: `${relation.student.user.profile.firstName} ${relation.student.user.profile.lastName}`,
        firstName: relation.student.user.profile.firstName,
        lastName: relation.student.user.profile.lastName,
        classGroups:
          relation.student.classGroups?.map(group => ({
            id: group.id,
            name: group.name,
            academicYear: group.academicYear
              ? {
                  id: group.academicYear.id,
                  name: group.academicYear.name,
                  startDate: group.academicYear.startDate,
                  endDate: group.academicYear.endDate,
                }
              : undefined,
          })) || [],
      }));

      return children;
    } catch (error) {
      throw new BadRequestException('Error al obtener la lista de hijos');
    }
  }

  // ==================== FAMILY NOTIFICATIONS ====================

  /**
   * Genera notificaciones automáticas para familias cuando hay ausencias o tardanzas
   * @param studentId - ID del estudiante
   * @param status - Estado de asistencia (ABSENT o LATE)
   */
  private async triggerFamilyNotifications(
    studentId: string,
    status: AttendanceStatus,
    recordDate?: Date
  ): Promise<void> {
    try {
      // Solo generar notificaciones para ausencias y tardanzas
      if (
        status !== AttendanceStatus.ABSENT &&
        status !== AttendanceStatus.LATE
      ) {
        return;
      }

      // Obtener información del estudiante y su familia
      const familyRelations = await this.familyStudentRepository.find({
        where: { student: { id: studentId } },
        relations: [
          'family',
          'family.primaryContact',
          'family.primaryContact.profile',
          'family.secondaryContact',
          'family.secondaryContact.profile',
          'student',
          'student.user',
          'student.user.profile',
        ],
      });

      if (familyRelations.length === 0) {
        return;
      }

      // Generar alertas para cada familia relacionada (normalmente será una)
      for (const relation of familyRelations) {
        const family = relation.family;
        const student = relation.student;

        if (!family || !student) {
          continue;
        }

        try {
          // Generar alertas automáticas para esta familia
          await this.familyAlertsService.generateAlertsForFamily(family.id);

          // Log de la notificación generada
          const studentName = student.user?.profile?.firstName || 'Estudiante';
          const statusText =
            status === AttendanceStatus.ABSENT ? 'ausencia' : 'tardanza';

          // Enviar email inmediato a los contactos de la familia
          try {
            const fullStudentName = student.user?.profile
              ? `${student.user.profile.firstName} ${student.user.profile.lastName}`
              : 'su hijo/a';
            const dateText = (
              recordDate ? new Date(recordDate) : new Date()
            ).toLocaleDateString('es-ES', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            });
            const isAbsent = status === AttendanceStatus.ABSENT;
            const subject = isAbsent
              ? `⚠️ Ausencia registrada: ${fullStudentName} - ${dateText}`
              : `⏰ Retraso registrado: ${fullStudentName} - ${dateText}`;

            const contacts = [
              family.primaryContact,
              family.secondaryContact,
            ].filter(c => c && c.email && c.email.includes('@'));

            await Promise.allSettled(
              contacts.map(contact => {
                const contactName = contact.profile
                  ? `${contact.profile.firstName} ${contact.profile.lastName}`
                  : contact.email;
                const html = `
                  <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <div style="background: ${
                      isAbsent ? '#ff4d4f' : '#faad14'
                    }; color: white; padding: 16px 24px; border-radius: 8px 8px 0 0;">
                      <h2 style="margin: 0;">${
                        isAbsent ? 'Ausencia registrada' : 'Retraso registrado'
                      }</h2>
                    </div>
                    <div style="border: 1px solid #e8e8e8; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
                      <p>Hola ${contactName},</p>
                      <p>Le informamos de que <strong>${fullStudentName}</strong> ha sido marcado/a como
                      <strong>${
                        isAbsent ? 'AUSENTE' : 'CON RETRASO'
                      }</strong> en el listado de clase el día <strong>${dateText}</strong>.</p>
                      <p>Si la ausencia está justificada, puede enviar una solicitud de justificación desde la plataforma
                      en el apartado de <strong>Asistencia</strong>.</p>
                      <p style="margin-top: 24px;">Un saludo,<br/>Mundo World School</p>
                    </div>
                  </div>`;
                return this.emailService.sendEmail({
                  to: contact.email,
                  subject,
                  htmlContent: html,
                  textContent: `${subject}. Puede justificar la ausencia desde la plataforma.`,
                  priority: EmailPriority.HIGH,
                  userId: contact.id,
                  triggerEvent: isAbsent
                    ? 'student_marked_absent'
                    : 'student_marked_late',
                  triggerResourceId: studentId,
                  triggerResourceType: 'attendance_record',
                });
              })
            );
          } catch (emailError) {
            // No fallar todo el proceso si el email falla
          }
        } catch (alertError) {
          // Continuar con otras familias si una falla
        }
      }
    } catch (error) {
      // No lanzar el error para evitar que falle la creación del registro de asistencia
    }
  }

  // ==================== EMAIL NOTIFICATION METHODS ====================

  /**
   * Envía notificaciones por email directamente a los profesores sobre una nueva solicitud de asistencia
   */
  private async notifyTeachersDirectly(requestId: string): Promise<void> {
    try {
      // Obtener la solicitud con todas las relaciones necesarias
      const request = await this.attendanceRequestRepository.findOne({
        where: { id: requestId },
        relations: [
          'student',
          'student.user',
          'student.user.profile',
          'student.classGroups',
          'student.classGroups.tutor',
          'student.classGroups.tutor.user',
          'requestedBy',
        ],
      });

      if (!request) {
        return;
      }

      const recipients = await this.getAttendanceRequestRecipientUserIds(
        request
      );
      const recipientIds = recipients.map(recipient => recipient.userId);
      if (recipientIds.length === 0) {
        return;
      }
      const teachers = await this.userRepository.find({
        where: { id: In(recipientIds) },
      });

      // Preparar datos para la plantilla
      const templateData = await this.prepareTeacherNotificationData(request);

      // Enviar email a cada profesor
      const emailPromises = teachers.map(async teacher => {
        try {
          const teacherEmail = teacher.email;

          if (!teacherEmail) {
            return;
          }

          await this.emailService.sendEmail({
            to: teacherEmail,
            subject: `📝 Nueva solicitud de justificación de ${templateData.studentName}`,
            templateType: EmailTemplateType.ATTENDANCE_REQUEST_TEACHER,
            templateData: {
              ...templateData,
              teacherName: teacher.email.split('@')[0],
            },
            priority: EmailPriority.NORMAL,
            userId: teacher.id,
            triggerEvent: 'attendance_request_created',
            triggerResourceId: requestId,
            triggerResourceType: 'attendance_request',
            triggeredBy: request.requestedById,
          });
        } catch (error) {
          this.logger.warn(
            `No se pudo enviar un aviso de solicitud de asistencia al profesor: ${
              error instanceof Error ? error.message : String(error)
            }`
          );
        }
      });

      await Promise.allSettled(emailPromises);
    } catch (error) {
      throw error;
    }
  }

  /**
   * Envía notificación por email a la familia cuando su solicitud es revisada
   */
  private async notifyFamilyRequestReviewed(
    requestId: string,
    reviewedById: string
  ): Promise<void> {
    try {
      // Obtener la solicitud con todas las relaciones necesarias
      const request = await this.attendanceRequestRepository.findOne({
        where: { id: requestId },
        relations: [
          'student',
          'student.user',
          'student.user.profile',
          'student.classGroups',
          'requestedBy',
          'reviewedBy',
        ],
      });

      if (!request) {
        return;
      }

      // Obtener email de la familia
      const familyEmail = request.requestedBy.email;
      if (!familyEmail) {
        return;
      }

      // Preparar datos para la plantilla
      const templateData = await this.prepareFamilyNotificationData(request);

      // Enviar email a la familia
      await this.emailService.sendEmail({
        to: familyEmail,
        subject: `${
          request.status === AttendanceRequestStatus.APPROVED
            ? '✅ Solicitud APROBADA'
            : '❌ Solicitud RECHAZADA'
        } - ${templateData.studentName}`,
        templateType: EmailTemplateType.ATTENDANCE_REQUEST_REVIEWED,
        templateData,
        priority: EmailPriority.NORMAL,
        userId: request.requestedBy.id,
        triggerEvent: 'attendance_request_reviewed',
        triggerResourceId: requestId,
        triggerResourceType: 'attendance_request',
        triggeredBy: reviewedById,
      });
    } catch (error) {
      throw error;
    }
  }

  /**
   * Crear un aviso compartido para el tutor y el profesor de la primera sesión.
   */
  private async createAttendanceInAppNotification(
    request: AttendanceRequest
  ): Promise<void> {
    // Re-fetch with needed relations
    const fullRequest = await this.attendanceRequestRepository.findOne({
      where: { id: request.id },
      relations: [
        'student',
        'student.user',
        'student.user.profile',
        'student.classGroups',
        'student.classGroups.tutor',
        'student.classGroups.tutor.user',
      ],
    });

    if (!fullRequest?.student) {
      return;
    }

    const studentName = fullRequest.student.user?.profile
      ? `${fullRequest.student.user.profile.firstName || ''} ${
          fullRequest.student.user.profile.lastName || ''
        }`.trim()
      : 'Estudiante';

    const requestType = fullRequest.type || 'justificación';
    const reason = fullRequest.reason || 'Sin motivo especificado';

    const recipients = await this.getAttendanceRequestRecipientUserIds(
      fullRequest
    );
    if (recipients.length === 0) {
      return;
    }

    for (const recipient of recipients) {
      try {
        await this.communicationsService.createNotification({
          type: NotificationType.ATTENDANCE,
          title: 'Nueva solicitud de asistencia',
          content: `${studentName} - ${requestType}: ${reason}`,
          userId: recipient.userId,
          relatedStudentId: fullRequest.student.id,
          relatedGroupId: recipient.classGroupId,
          relatedResourceId: fullRequest.id,
          relatedResourceType: 'attendance_request',
          triggeredById: fullRequest.requestedById,
        });
      } catch (error) {
        this.logger.warn(
          `No se pudo crear la notificación interna de asistencia para ${
            recipient.userId
          }: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }

    this.notificationsGateway.sendAcademicUpdate(
      recipients.map(recipient => recipient.userId),
      {
        entityType: 'attendance_request',
        entityId: fullRequest.id,
        action: 'created',
        effectiveAt: this.normalizedAcademicDate(fullRequest.date),
        correlationId: fullRequest.id,
      }
    );
  }

  /**
   * Prepara los datos para la plantilla de notificación a profesores
   */
  private async prepareTeacherNotificationData(
    request: AttendanceRequest
  ): Promise<any> {
    // Cargar explícitamente el estudiante con sus relaciones
    const student = await this.studentRepository.findOne({
      where: { id: request.studentId },
      relations: ['user', 'user.profile', 'classGroups'],
    });

    const studentName = student?.user?.profile
      ? `${student.user.profile.firstName} ${student.user.profile.lastName}`
      : 'Estudiante';
    const familyName = request.requestedBy.email.split('@')[0];

    // Obtener clase principal del estudiante
    const mainClass = student?.classGroups?.[0]?.name || 'Clase no asignada';

    // Mapear tipo de solicitud a etiqueta legible
    const requestTypeLabels = {
      [AttendanceRequestType.ABSENCE]: 'Falta justificada',
      [AttendanceRequestType.LATE_ARRIVAL]: 'Llegada tardía',
      [AttendanceRequestType.EARLY_DEPARTURE]: 'Salida anticipada',
    };

    return {
      studentName,
      studentInitials: this.getInitials(studentName),
      studentClass: mainClass,
      familyName,
      requestDate: new Date().toLocaleDateString('es-ES', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      absenceDate: new Date(request.date).toLocaleDateString('es-ES', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      requestTypeLabel: requestTypeLabels[request.type],
      reason: request.reason,
      expectedArrivalTime: request.expectedArrivalTime || null,
      expectedDepartureTime: request.expectedDepartureTime || null,
      platformUrl: PUBLIC_PLATFORM_URL,
      schoolName: 'Mundo World School',
    };
  }

  /**
   * Prepara los datos para la plantilla de notificación a familias
   */
  private async prepareFamilyNotificationData(
    request: AttendanceRequest
  ): Promise<any> {
    // Cargar explícitamente el estudiante con sus relaciones
    const student = await this.studentRepository.findOne({
      where: { id: request.studentId },
      relations: ['user', 'user.profile', 'classGroups'],
    });

    const studentName = student?.user?.profile
      ? `${student.user.profile.firstName} ${student.user.profile.lastName}`
      : 'Estudiante';
    const familyName = request.requestedBy.email.split('@')[0];
    const teacherName = request.reviewedBy?.email.split('@')[0] || 'Profesor';

    // Obtener clase principal del estudiante
    const mainClass = student?.classGroups?.[0]?.name || 'Clase no asignada';

    // Mapear tipo de solicitud a etiqueta legible
    const requestTypeLabels = {
      [AttendanceRequestType.ABSENCE]: 'Falta justificada',
      [AttendanceRequestType.LATE_ARRIVAL]: 'Llegada tardía',
      [AttendanceRequestType.EARLY_DEPARTURE]: 'Salida anticipada',
    };

    return {
      familyName,
      studentName,
      studentInitials: this.getInitials(studentName),
      studentClass: mainClass,
      absenceDate: new Date(request.date).toLocaleDateString('es-ES', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      requestTypeLabel: requestTypeLabels[request.type],
      reviewDate: request.reviewedAt
        ? new Date(request.reviewedAt).toLocaleDateString('es-ES', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Fecha no disponible',
      teacherName,
      teacherInitials: this.getInitials(teacherName),
      teacherRole: 'Profesor/a',
      reviewNote: request.reviewNote || null,
      isApproved: request.status === AttendanceRequestStatus.APPROVED,
      platformUrl: PUBLIC_PLATFORM_URL,
      schoolName: 'Mundo World School',
    };
  }

  /**
   * Obtiene las iniciales de un nombre completo
   */
  private getInitials(fullName: string): string {
    if (!fullName) return '??';

    const names = fullName.trim().split(' ');
    if (names.length === 1) {
      return names[0].charAt(0).toUpperCase();
    }

    return names
      .map(name => name.charAt(0).toUpperCase())
      .slice(0, 2)
      .join('');
  }

  // ==================== ADMIN ANALYTICS METHODS ====================

  /**
   * Get attendance records created by a specific teacher
   * @param teacherId - The ID of the teacher
   * @param startDate - Optional start date filter (YYYY-MM-DD)
   * @param endDate - Optional end date filter (YYYY-MM-DD)
   * @param limit - Maximum number of records to return (default 100)
   * @returns Promise with records created by the teacher
   */
  async getRecordsByTeacher(
    teacherId: string,
    startDate?: string,
    endDate?: string,
    limit: number = 100
  ): Promise<any> {
    try {
      const queryBuilder = this.attendanceRecordRepository
        .createQueryBuilder('record')
        .leftJoinAndSelect('record.student', 'student')
        .leftJoinAndSelect('student.user', 'studentUser')
        .leftJoinAndSelect('studentUser.profile', 'studentProfile')
        .leftJoinAndSelect('record.markedBy', 'markedBy')
        .leftJoinAndSelect('markedBy.profile', 'markedByProfile')
        .where('record.markedById = :teacherId', { teacherId });

      // Apply date filters if provided
      if (startDate) {
        queryBuilder.andWhere('record.date >= :startDate', { startDate });
      }
      if (endDate) {
        queryBuilder.andWhere('record.date <= :endDate', { endDate });
      }

      const records = await queryBuilder
        .orderBy('record.date', 'DESC')
        .addOrderBy('record.markedAt', 'DESC')
        .limit(limit)
        .getMany();

      // Calculate stats
      const totalRecords = records.length;
      const statsByStatus = {
        present: records.filter(r => r.status === 'present').length,
        absent: records.filter(r => r.status === 'absent').length,
        late: records.filter(r => r.status === 'late').length,
        justifiedLate: records.filter(r => r.status === 'justified_late')
          .length,
        earlyDeparture: records.filter(r => r.status === 'early_departure')
          .length,
        justifiedAbsence: records.filter(r => r.status === 'justified_absence')
          .length,
      };

      // Group by date to see activity
      const recordsByDate = records.reduce((acc, record) => {
        // Handle both Date objects and string dates from TypeORM
        const date =
          record.date instanceof Date
            ? record.date.toISOString().split('T')[0]
            : String(record.date).split('T')[0];
        if (!acc[date]) {
          acc[date] = 0;
        }
        acc[date]++;
        return acc;
      }, {} as Record<string, number>);

      return {
        teacher: records[0]?.markedBy || null,
        totalRecords,
        statsByStatus,
        recordsByDate,
        records,
      };
    } catch (error) {
      throw new Error('Error al obtener registros del profesor');
    }
  }

  /**
   * Get aggregated statistics for all teachers
   * @param startDate - Start date (YYYY-MM-DD)
   * @param endDate - End date (YYYY-MM-DD)
   * @returns Promise with teacher statistics
   */
  async getTeacherStats(startDate: string, endDate: string): Promise<any> {
    try {
      const records = await this.attendanceRecordRepository
        .createQueryBuilder('record')
        .leftJoinAndSelect('record.markedBy', 'markedBy')
        .leftJoinAndSelect('markedBy.profile', 'markedByProfile')
        .where('record.date BETWEEN :startDate AND :endDate', {
          startDate,
          endDate,
        })
        .andWhere('record.markedById IS NOT NULL')
        .getMany();

      // Group by teacher
      const teacherStats = records.reduce((acc, record) => {
        const teacherId = record.markedById;
        if (!teacherId) return acc;

        if (!acc[teacherId]) {
          acc[teacherId] = {
            teacher: {
              id: teacherId,
              name: record.markedBy?.profile
                ? `${record.markedBy.profile.firstName} ${record.markedBy.profile.lastName}`
                : 'Unknown',
              email: record.markedBy?.email || '',
            },
            totalRecords: 0,
            recordsByStatus: {
              present: 0,
              absent: 0,
              late: 0,
              justifiedLate: 0,
              earlyDeparture: 0,
              justifiedAbsence: 0,
            },
            uniqueStudents: new Set(),
            uniqueDates: new Set(),
            lastActivityDate: null,
          };
        }

        acc[teacherId].totalRecords++;
        acc[teacherId].recordsByStatus[record.status]++;
        acc[teacherId].uniqueStudents.add(record.studentId);
        acc[teacherId].uniqueDates.add(record.date);

        // Track last activity
        if (
          !acc[teacherId].lastActivityDate ||
          record.date > acc[teacherId].lastActivityDate
        ) {
          acc[teacherId].lastActivityDate = record.date;
        }

        return acc;
      }, {} as Record<string, any>);

      // Convert sets to counts
      const teacherStatsArray = Object.values(teacherStats).map(
        (stats: any) => ({
          ...stats,
          uniqueStudents: stats.uniqueStudents.size,
          uniqueDates: stats.uniqueDates.size,
        })
      );

      // Sort by total records descending
      teacherStatsArray.sort((a, b) => b.totalRecords - a.totalRecords);

      return {
        period: { startDate, endDate },
        totalTeachers: teacherStatsArray.length,
        teachers: teacherStatsArray,
      };
    } catch (error) {
      throw new Error('Error al obtener estadísticas de profesores');
    }
  }

  /**
   * Get system-wide attendance alerts
   * @param days - Number of days to analyze (default 30)
   * @returns Promise with alerts for teachers and students
   */
  async getAttendanceAlerts(days: number = 30): Promise<any> {
    try {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);
      const startDateStr = startDate.toISOString().split('T')[0];
      const endDateStr = new Date().toISOString().split('T')[0];

      // Get all attendance records in the period
      const records = await this.attendanceRecordRepository
        .createQueryBuilder('record')
        .leftJoinAndSelect('record.student', 'student')
        .leftJoinAndSelect('student.user', 'studentUser')
        .leftJoinAndSelect('studentUser.profile', 'studentProfile')
        .leftJoinAndSelect('record.markedBy', 'markedBy')
        .leftJoinAndSelect('markedBy.profile', 'markedByProfile')
        .where('record.date >= :startDate', { startDate: startDateStr })
        .andWhere('record.date <= :endDate', { endDate: endDateStr })
        .andWhere('studentUser.isActive = :isActive', { isActive: true })
        .getMany();

      // Find students with low attendance
      const studentStats = records.reduce((acc, record) => {
        const studentId = record.studentId;
        if (!acc[studentId]) {
          acc[studentId] = {
            student: {
              id: studentId,
              name: record.student?.user?.profile
                ? `${record.student.user.profile.firstName} ${record.student.user.profile.lastName}`
                : 'Unknown',
              enrollmentNumber: record.student?.enrollmentNumber || '',
            },
            totalDays: 0,
            present: 0,
            absent: 0,
            late: 0,
            justifiedAbsence: 0,
            consecutiveAbsences: 0,
            currentStreak: 0,
          };
        }

        acc[studentId].totalDays++;
        if (record.status === 'present') acc[studentId].present++;
        if (record.status === 'absent') {
          acc[studentId].absent++;
          acc[studentId].currentStreak++;
          if (
            acc[studentId].currentStreak > acc[studentId].consecutiveAbsences
          ) {
            acc[studentId].consecutiveAbsences = acc[studentId].currentStreak;
          }
        } else {
          acc[studentId].currentStreak = 0;
        }
        if (record.status === 'late') acc[studentId].late++;
        if (record.status === 'justified_absence')
          acc[studentId].justifiedAbsence++;

        return acc;
      }, {} as Record<string, any>);

      // Calculate attendance rate and identify alerts
      const studentAlerts = Object.values(studentStats)
        .map((stats: any) => ({
          ...stats,
          // Política LOMLOE (igual que el boletín): solo restan faltas (injustificadas + justificadas).
          attendanceRate:
            stats.totalDays > 0
              ? ((stats.totalDays - stats.absent - stats.justifiedAbsence) /
                  stats.totalDays) *
                100
              : 0,
        }))
        .filter(
          stats => stats.attendanceRate < 85 || stats.consecutiveAbsences >= 3
        )
        .map(stats => ({
          ...stats,
          alertType:
            stats.attendanceRate < 70
              ? 'critical'
              : stats.consecutiveAbsences >= 3
              ? 'warning'
              : 'info',
          reason:
            stats.attendanceRate < 70
              ? `Asistencia muy baja (${stats.attendanceRate.toFixed(1)}%)`
              : `${stats.consecutiveAbsences} ausencias consecutivas`,
        }))
        .sort((a, b) => {
          // Sort by alert type: critical > warning > info
          const order = { critical: 0, warning: 1, info: 2 };
          return order[a.alertType] - order[b.alertType];
        });

      // Find teachers with no recent activity
      const teachersWithRecords = new Set(
        records.map(r => r.markedById).filter(Boolean)
      );
      const allTeachers = await this.userRepository.find({
        where: { role: UserRole.TEACHER },
        relations: ['profile'],
      });

      const teacherAlerts = allTeachers
        .filter(teacher => !teachersWithRecords.has(teacher.id))
        .map(teacher => ({
          teacher: {
            id: teacher.id,
            name: teacher.profile
              ? `${teacher.profile.firstName} ${teacher.profile.lastName}`
              : 'Unknown',
            email: teacher.email,
          },
          alertType: 'warning',
          reason: `Sin registros de asistencia en los últimos ${days} días`,
        }));

      return {
        period: { startDate: startDateStr, endDate: endDateStr, days },
        summary: {
          totalStudentAlerts: studentAlerts.length,
          criticalStudents: studentAlerts.filter(
            a => a.alertType === 'critical'
          ).length,
          totalTeacherAlerts: teacherAlerts.length,
        },
        studentAlerts,
        teacherAlerts,
      };
    } catch (error) {
      throw new Error('Error al obtener alertas de asistencia');
    }
  }

  /**
   * Get system-wide overview of attendance
   * @param startDate - Start date (YYYY-MM-DD)
   * @param endDate - End date (YYYY-MM-DD)
   * @returns Promise with global attendance metrics
   */
  async getAttendanceOverview(
    startDate: string,
    endDate: string
  ): Promise<any> {
    try {
      const records = await this.attendanceRecordRepository
        .createQueryBuilder('record')
        .where('record.date BETWEEN :startDate AND :endDate', {
          startDate,
          endDate,
        })
        .getMany();

      const totalRecords = records.length;
      const byStatus = {
        present: records.filter(r => r.status === 'present').length,
        absent: records.filter(r => r.status === 'absent').length,
        late: records.filter(r => r.status === 'late').length,
        justifiedLate: records.filter(r => r.status === 'justified_late')
          .length,
        earlyDeparture: records.filter(r => r.status === 'early_departure')
          .length,
        justifiedAbsence: records.filter(r => r.status === 'justified_absence')
          .length,
      };

      const uniqueStudents = new Set(records.map(r => r.studentId)).size;
      const uniqueDates = new Set(records.map(r => r.date)).size;

      // Política LOMLOE (igual que el boletín): retrasos y salidas anticipadas cuentan como
      // asistencia; solo restan faltas (injustificadas + justificadas).
      const attendanceRate =
        totalRecords > 0
          ? ((totalRecords - byStatus.absent - byStatus.justifiedAbsence) /
              totalRecords) *
            100
          : 0;

      const punctualityRate =
        totalRecords > 0 ? (byStatus.present / totalRecords) * 100 : 0;

      return {
        period: { startDate, endDate },
        totalRecords,
        uniqueStudents,
        uniqueDates,
        byStatus,
        rates: {
          attendance: attendanceRate,
          punctuality: punctualityRate,
        },
      };
    } catch (error) {
      throw new Error('Error al obtener vista general de asistencia');
    }
  }

  // ==================== SECURITY METHODS ====================

  /**
   * Verify if a family user has access to a specific student
   * @param familyUserId - The ID of the family user
   * @param studentId - The ID of the student
   * @returns Promise<boolean> - true if family has access, false otherwise
   */
  private async verifyFamilyStudentAccess(
    familyUserId: string,
    studentId: string
  ): Promise<boolean> {
    try {
      // Check if there's a family-student relationship
      const familyRelation = await this.familyStudentRepository.findOne({
        where: [
          // Check if family user is primary contact
          {
            family: { primaryContact: { id: familyUserId } },
            student: { id: studentId },
          },
          // Check if family user is secondary contact
          {
            family: { secondaryContact: { id: familyUserId } },
            student: { id: studentId },
          },
        ],
      });

      return !!familyRelation;
    } catch (error) {
      return false;
    }
  }
}
