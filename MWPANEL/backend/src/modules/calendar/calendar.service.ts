import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { Repository, Between, In, Like, QueryBuilder, DataSource } from 'typeorm';
import {
  CalendarEvent,
  CalendarEventGroup,
  CalendarEventSubject,
  CalendarEventStudent,
  CalendarEventReminder,
  CalendarEventTemplate,
  CalendarEventType,
  CalendarEventVisibility,
} from './entities';
import {
  CreateCalendarEventDto,
  UpdateCalendarEventDto,
  CalendarEventQueryDto,
  CreateEventTemplateDto,
  UpdateEventTemplateDto,
} from './dto';
import { User } from '../users/entities/user.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { Student } from '../students/entities/student.entity';
import { Family, FamilyStudent } from '../users/entities/family.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';

// TypeORM expands empty IN lists poorly for UUID columns. A valid UUID that
// cannot belong to any persisted entity keeps the query type-safe and empty.
const NON_MATCHING_UUID = '00000000-0000-0000-0000-000000000000';

@Injectable()
export class CalendarService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @InjectRepository(CalendarEvent)
    private calendarEventsRepository: Repository<CalendarEvent>,
    @InjectRepository(CalendarEventGroup)
    private eventGroupsRepository: Repository<CalendarEventGroup>,
    @InjectRepository(CalendarEventSubject)
    private eventSubjectsRepository: Repository<CalendarEventSubject>,
    @InjectRepository(CalendarEventStudent)
    private eventStudentsRepository: Repository<CalendarEventStudent>,
    @InjectRepository(CalendarEventReminder)
    private eventRemindersRepository: Repository<CalendarEventReminder>,
    @InjectRepository(CalendarEventTemplate)
    private eventTemplatesRepository: Repository<CalendarEventTemplate>,
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectRepository(Teacher)
    private teachersRepository: Repository<Teacher>,
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    @InjectRepository(Family)
    private familiesRepository: Repository<Family>,
    @InjectRepository(FamilyStudent)
    private familyStudentsRepository: Repository<FamilyStudent>,
    @InjectRepository(SubjectAssignment)
    private subjectAssignmentRepository: Repository<SubjectAssignment>,
  ) {}

  // ==================== CRUD EVENTOS ====================

  async create(
    createEventDto: CreateCalendarEventDto,
    userId: string,
  ): Promise<CalendarEvent> {
    // Validar fechas
    const startDate = new Date(createEventDto.startDate);
    const endDate = new Date(createEventDto.endDate);

    if (endDate <= startDate) {
      throw new BadRequestException(
        'La fecha de fin debe ser posterior a la fecha de inicio',
      );
    }

    // Crear el evento
    const event = this.calendarEventsRepository.create({
      ...createEventDto,
      startDate,
      endDate,
      recurrenceEnd: createEventDto.recurrenceEnd
        ? new Date(createEventDto.recurrenceEnd)
        : null,
      createdById: userId,
    });

    const savedEvent = await this.calendarEventsRepository.save(event);

    // Crear asignaciones si se proporcionan
    await this.createEventAssignments(savedEvent.id, createEventDto);

    // Crear recordatorios automáticos si está habilitado
    if (createEventDto.autoNotify) {
      await this.createAutoReminders(savedEvent);
    }

    return this.findOne(savedEvent.id, userId);
  }

  async findAll(
    query: CalendarEventQueryDto,
    userId: string,
  ): Promise<any[]> {

    const user = await this.usersRepository.findOne({
      where: { id: userId },
      relations: ['profile'],
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }


    const queryBuilder = this.calendarEventsRepository
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.createdBy', 'createdBy')
      .leftJoinAndSelect('createdBy.profile', 'createdByProfile')
      .leftJoinAndSelect('event.eventGroups', 'eventGroups')
      .leftJoinAndSelect('eventGroups.classGroup', 'classGroup')
      .leftJoinAndSelect('event.eventSubjects', 'eventSubjects')
      .leftJoinAndSelect('eventSubjects.subject', 'subject')
      .leftJoinAndSelect('event.eventStudents', 'eventStudents')
      .leftJoinAndSelect('eventStudents.student', 'student')
      .leftJoinAndSelect('event.relatedTask', 'relatedTask')
      .where('event.isActive = :isActive', { isActive: true });

    // Aplicar filtros de fecha
    if (query.startDate && query.endDate) {
      queryBuilder.andWhere(
        'event.startDate <= :endDate AND event.endDate >= :startDate',
        {
          startDate: new Date(query.startDate),
          endDate: new Date(query.endDate),
        },
      );
    }

    // Filtrar por tipo
    if (query.type) {
      queryBuilder.andWhere('event.type = :type', { type: query.type });
    }

    // Filtrar por texto de búsqueda
    if (query.search) {
      queryBuilder.andWhere(
        '(event.title ILIKE :search OR event.description ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    // Filtrar por tags
    if (query.tags && query.tags.length > 0) {
      queryBuilder.andWhere('event.tags && :tags', { tags: query.tags });
    }

    // Filtrar por estudiante específico
    if (query.studentId) {
      queryBuilder.andWhere(
        '(eventStudents.student.id = :studentId OR ' +
        'eventGroups.classGroup.id IN (SELECT cg.id FROM class_groups cg ' +
        'INNER JOIN students s ON s.classGroupId = cg.id WHERE s.id = :studentId))',
        { studentId: query.studentId }
      );
    }

    // Filtrar por grupo de clase
    if (query.classGroupIds && query.classGroupIds.length > 0) {
      queryBuilder.andWhere('eventGroups.classGroup.id IN (:...classGroupIds)', {
        classGroupIds: query.classGroupIds,
      });
    }

    // Filtrar por asignatura
    if (query.subjectIds && query.subjectIds.length > 0) {
      queryBuilder.andWhere('eventSubjects.subject.id IN (:...subjectIds)', {
        subjectIds: query.subjectIds,
      });
    }

    // Aplicar filtros de visibilidad según el rol del usuario
    await this.applyVisibilityFilters(queryBuilder, user, query);

    queryBuilder.orderBy('event.startDate', 'ASC');

    // DEBUG: Log SQL query

    const results = await queryBuilder.getMany();
    const secretariaEvents = await this.getSecretariaCalendarEvents(query);
    return [...results, ...secretariaEvents].sort(
      (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime(),
    );
  }

  /**
   * Secretaría remains the source of truth for the school calendar.  MW Panel
   * reads those rows directly from the shared schema, so holidays and manual
   * centre events cannot drift between two copied tables.
   */
  private async getSecretariaCalendarEvents(query: CalendarEventQueryDto): Promise<any[]> {
    const from = query.startDate ? new Date(query.startDate).toISOString().slice(0, 10) : null;
    const to = query.endDate ? new Date(query.endDate).toISOString().slice(0, 10) : null;
    const external: any[] = [];

    if (!query.type || query.type === CalendarEventType.GENERAL_EVENT || query.type === CalendarEventType.MEETING || query.type === CalendarEventType.EVALUATION) {
      const manualRows = await this.dataSource.query(
        `SELECT e.id, e.title, e.description, e.event_type AS "eventType",
                to_char(e.event_date, 'YYYY-MM-DD') AS date,
                NULLIF(e.event_time, '') AS "eventTime",
                NULLIF(e.end_time, '') AS "endTime", e.location
           FROM secretaria.events e
          WHERE ($1::date IS NULL OR e.event_date >= $1::date)
            AND ($2::date IS NULL OR e.event_date <= $2::date)
          ORDER BY e.event_date, e.event_time NULLS LAST`,
        [from, to],
      );
      for (const row of manualRows) {
        const type = this.mapSecretariaEventType(row.eventType);
        if (query.type && query.type !== type) continue;
        external.push(this.toExternalCalendarEvent({
          id: `secretaria-event-${row.id}`,
          sourceId: row.id,
          title: row.title,
          description: row.description,
          date: row.date,
          startTime: row.eventTime,
          endTime: row.endTime,
          location: row.location,
          type,
          color: this.externalEventColor(type),
          sourceKind: 'event',
        }));
      }
    }

    if (!query.type || query.type === CalendarEventType.HOLIDAY) {
      const nonClassRows = await this.dataSource.query(
        `SELECT nc.id, nc.label, nc.kind,
                to_char(day_value, 'YYYY-MM-DD') AS date,
                to_char(nc.date, 'YYYY-MM-DD') AS "rangeStart",
                to_char(COALESCE(nc.end_date, nc.date), 'YYYY-MM-DD') AS "rangeEnd"
           FROM secretaria.non_class_days nc
           JOIN secretaria.academic_years ay ON ay.id = nc.academic_year_id
          CROSS JOIN LATERAL generate_series(
            GREATEST(nc.date, COALESCE($1::date, nc.date)),
            LEAST(COALESCE(nc.end_date, nc.date), COALESCE($2::date, COALESCE(nc.end_date, nc.date))),
            interval '1 day'
          ) AS day_value
          WHERE ay.is_active = true
            AND ($1::date IS NULL OR COALESCE(nc.end_date, nc.date) >= $1::date)
            AND ($2::date IS NULL OR nc.date <= $2::date)
          ORDER BY day_value, nc.label`,
        [from, to],
      );
      for (const row of nonClassRows) {
        external.push(this.toExternalCalendarEvent({
          id: `secretaria-nonclass-${row.id}-${row.date}`,
          sourceId: row.id,
          title: row.label,
          description: this.nonClassKindLabel(row.kind),
          date: row.date,
          type: CalendarEventType.HOLIDAY,
          color: '#8B6FA8',
          sourceKind: 'non_class_day',
          rangeStart: row.rangeStart,
          rangeEnd: row.rangeEnd,
        }));
      }
    }

    if (query.search) {
      const needle = query.search.toLocaleLowerCase('es');
      return external.filter((event) =>
        `${event.title} ${event.description || ''}`.toLocaleLowerCase('es').includes(needle),
      );
    }
    return external;
  }

  private toExternalCalendarEvent(data: any): any {
    const startTime = data.startTime || '00:00';
    const endTime = data.endTime || '23:59';
    return {
      id: data.id,
      title: data.title,
      description: data.description || null,
      startDate: `${data.date}T${startTime}:00`,
      endDate: `${data.date}T${endTime}:59`,
      type: data.type,
      visibility: CalendarEventVisibility.PUBLIC,
      color: data.color,
      isAllDay: !data.startTime,
      location: data.location || null,
      isRecurrent: false,
      recurrenceType: 'none',
      tags: ['secretaria', 'calendario-escolar'],
      priority: data.type === CalendarEventType.HOLIDAY ? 2 : 1,
      isActive: true,
      autoNotify: false,
      notifyBefore: 0,
      attachments: [],
      links: [],
      createdBy: null,
      eventGroups: [],
      eventSubjects: [],
      eventStudents: [],
      source: 'secretaria',
      sourceId: data.sourceId,
      sourceKind: data.sourceKind,
      sourceRangeStart: data.rangeStart || data.date,
      sourceRangeEnd: data.rangeEnd || data.date,
    };
  }

  private mapSecretariaEventType(type: string): CalendarEventType {
    if (type === 'reunion') return CalendarEventType.MEETING;
    if (type === 'examen_oficial' || type === 'convocatoria') return CalendarEventType.EVALUATION;
    return CalendarEventType.GENERAL_EVENT;
  }

  private externalEventColor(type: CalendarEventType): string {
    if (type === CalendarEventType.MEETING) return '#5B93C4';
    if (type === CalendarEventType.EVALUATION) return '#C46A5A';
    return '#579172';
  }

  private nonClassKindLabel(kind: string): string {
    return ({ festivo: 'Festivo escolar', puente: 'Puente escolar', descanso: 'Día no lectivo', vacaciones: 'Vacaciones escolares' } as Record<string, string>)[kind] || 'Día sin clase';
  }

  async findOne(id: string, userId: string): Promise<any> {
    if (this.isSecretariaEventId(id)) {
      const event = (await this.getSecretariaCalendarEvents({})).find((item) => item.id === id);
      if (!event) throw new NotFoundException('Evento de Secretaría no encontrado');
      return event;
    }
    const event = await this.calendarEventsRepository.findOne({
      where: { id, isActive: true },
      relations: [
        'createdBy',
        'createdBy.profile',
        'lastModifiedBy',
        'lastModifiedBy.profile',
        'eventGroups',
        'eventGroups.classGroup',
        'eventSubjects',
        'eventSubjects.subject',
        'eventStudents',
        'eventStudents.student',
        'eventStudents.student.user',
        'eventStudents.student.user.profile',
        'relatedTask',
        'reminders',
      ],
    });

    if (!event) {
      throw new NotFoundException('Evento no encontrado');
    }

    // Verificar permisos de visualización
    await this.checkViewPermissions(event, userId);

    return event;
  }

  async update(
    id: string,
    updateEventDto: UpdateCalendarEventDto,
    userId: string,
  ): Promise<any> {
    if (this.isSecretariaEventId(id)) {
      return this.updateSecretariaEvent(id, updateEventDto, userId);
    }
    const event = await this.findOne(id, userId);

    // Verificar permisos de edición
    await this.checkEditPermissions(event, userId);

    // Validar fechas si se actualizan
    if (updateEventDto.startDate || updateEventDto.endDate) {
      const startDate = updateEventDto.startDate
        ? new Date(updateEventDto.startDate)
        : event.startDate;
      const endDate = updateEventDto.endDate
        ? new Date(updateEventDto.endDate)
        : event.endDate;

      if (endDate <= startDate) {
        throw new BadRequestException(
          'La fecha de fin debe ser posterior a la fecha de inicio',
        );
      }
    }

    // Actualizar evento - Extraer campos de relaciones que no van en la entidad principal
    const { classGroupIds, subjectIds, studentIds, ...eventData } = updateEventDto;
    
    const updateData = {
      ...eventData,
      lastModifiedById: userId,
      startDate: updateEventDto.startDate
        ? new Date(updateEventDto.startDate)
        : undefined,
      endDate: updateEventDto.endDate
        ? new Date(updateEventDto.endDate)
        : undefined,
      recurrenceEnd: updateEventDto.recurrenceEnd
        ? new Date(updateEventDto.recurrenceEnd)
        : undefined,
    };
    
    await this.calendarEventsRepository.update(id, updateData);

    // Actualizar asignaciones si se proporcionan
    if (
      updateEventDto.classGroupIds ||
      updateEventDto.subjectIds ||
      updateEventDto.studentIds
    ) {
      await this.updateEventAssignments(id, updateEventDto);
    }

    return this.findOne(id, userId);
  }

  async remove(id: string, userId: string): Promise<void> {
    if (this.isSecretariaEventId(id)) {
      await this.assertAdmin(userId);
      throw new BadRequestException(
        'Los elementos del calendario escolar se conservan. Puedes editarlos desde MW Panel o gestionarlos en Secretaría.',
      );
    }
    const event = await this.findOne(id, userId);

    // Verificar permisos de eliminación
    await this.checkEditPermissions(event, userId);

    // Soft delete
    await this.calendarEventsRepository.update(id, {
      isActive: false,
      lastModifiedById: userId,
    });
  }

  private isSecretariaEventId(id: string): boolean {
    return /^secretaria-(event|nonclass)-[0-9a-f-]{36}(?:-\d{4}-\d{2}-\d{2})?$/i.test(id);
  }

  private parseSecretariaEventId(id: string): { kind: 'event' | 'nonclass'; sourceId: string } | null {
    const match = id.match(/^secretaria-(event|nonclass)-([0-9a-f-]{36})(?:-\d{4}-\d{2}-\d{2})?$/i);
    return match ? { kind: match[1] as 'event' | 'nonclass', sourceId: match[2] } : null;
  }

  private async assertAdmin(userId: string): Promise<void> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    if (user.role !== 'admin') {
      throw new ForbiddenException('Solo administración puede modificar el calendario escolar');
    }
  }

  private async updateSecretariaEvent(
    id: string,
    updateEventDto: UpdateCalendarEventDto,
    userId: string,
  ): Promise<any> {
    await this.assertAdmin(userId);
    const source = this.parseSecretariaEventId(id);
    if (!source) throw new BadRequestException('Identificador de calendario no válido');

    if (source.kind === 'event') {
      const start = updateEventDto.startDate ? new Date(updateEventDto.startDate) : null;
      const end = updateEventDto.endDate ? new Date(updateEventDto.endDate) : null;
      const eventType = updateEventDto.type
        ? updateEventDto.type === CalendarEventType.MEETING
          ? 'reunion'
          : updateEventDto.type === CalendarEventType.EVALUATION
            ? 'examen_oficial'
            : 'otro'
        : null;
      await this.dataSource.query(
        `UPDATE secretaria.events
            SET title = COALESCE($2, title), description = COALESCE($3, description),
                location = COALESCE($4, location), event_type = COALESCE($5, event_type),
                event_time = COALESCE($6::time, event_time), end_time = COALESCE($7::time, end_time)
          WHERE id = $1`,
        [
          source.sourceId,
          updateEventDto.title || null,
          updateEventDto.description ?? null,
          updateEventDto.location ?? null,
          eventType,
          start ? `${String(start.getUTCHours()).padStart(2, '0')}:${String(start.getUTCMinutes()).padStart(2, '0')}` : null,
          end ? `${String(end.getUTCHours()).padStart(2, '0')}:${String(end.getUTCMinutes()).padStart(2, '0')}` : null,
        ],
      );
    } else {
      // The general event editor does not expose a date range.  Preserve the
      // authoritative vacation/holiday range and only edit its descriptive
      // fields here, avoiding accidental truncation to the clicked day.
      await this.dataSource.query(
        `UPDATE secretaria.non_class_days SET label = COALESCE($2, label) WHERE id = $1`,
        [source.sourceId, updateEventDto.title || null],
      );
    }

    const refreshed = (await this.getSecretariaCalendarEvents({})).find((item) => item.id === id);
    if (!refreshed) throw new NotFoundException('Evento de Secretaría no encontrado');
    return refreshed;
  }

  // ==================== MÉTODOS AUXILIARES ====================

  private async createEventAssignments(
    eventId: string,
    createEventDto: CreateCalendarEventDto,
  ): Promise<void> {
    // Crear asignaciones a grupos
    if (createEventDto.classGroupIds && createEventDto.classGroupIds.length > 0) {
      const groupAssignments = createEventDto.classGroupIds.map((groupId) =>
        this.eventGroupsRepository.create({ eventId, classGroupId: groupId }),
      );
      await this.eventGroupsRepository.save(groupAssignments);
    }

    // Crear asignaciones a asignaturas
    if (createEventDto.subjectIds && createEventDto.subjectIds.length > 0) {
      const subjectAssignments = createEventDto.subjectIds.map((subjectId) =>
        this.eventSubjectsRepository.create({ eventId, subjectId }),
      );
      await this.eventSubjectsRepository.save(subjectAssignments);
    }

    // Crear asignaciones a estudiantes específicos
    if (createEventDto.studentIds && createEventDto.studentIds.length > 0) {
      const studentAssignments = createEventDto.studentIds.map((studentId) =>
        this.eventStudentsRepository.create({ eventId, studentId }),
      );
      await this.eventStudentsRepository.save(studentAssignments);
    }
  }

  private async updateEventAssignments(
    eventId: string,
    updateEventDto: UpdateCalendarEventDto,
  ): Promise<void> {
    // Actualizar asignaciones a grupos
    if (updateEventDto.classGroupIds) {
      await this.eventGroupsRepository.delete({ eventId });
      if (updateEventDto.classGroupIds.length > 0) {
        const groupAssignments = updateEventDto.classGroupIds.map((groupId) =>
          this.eventGroupsRepository.create({ eventId, classGroupId: groupId }),
        );
        await this.eventGroupsRepository.save(groupAssignments);
      }
    }

    // Actualizar asignaciones a asignaturas
    if (updateEventDto.subjectIds) {
      await this.eventSubjectsRepository.delete({ eventId });
      if (updateEventDto.subjectIds.length > 0) {
        const subjectAssignments = updateEventDto.subjectIds.map((subjectId) =>
          this.eventSubjectsRepository.create({ eventId, subjectId }),
        );
        await this.eventSubjectsRepository.save(subjectAssignments);
      }
    }

    // Actualizar asignaciones a estudiantes
    if (updateEventDto.studentIds) {
      await this.eventStudentsRepository.delete({ eventId });
      if (updateEventDto.studentIds.length > 0) {
        const studentAssignments = updateEventDto.studentIds.map((studentId) =>
          this.eventStudentsRepository.create({ eventId, studentId }),
        );
        await this.eventStudentsRepository.save(studentAssignments);
      }
    }
  }

  private async createAutoReminders(event: CalendarEvent): Promise<void> {
    // Por ahora, crear recordatorio simple basado en notifyBefore
    const reminderTime = new Date(
      event.startDate.getTime() - (event.notifyBefore || 60) * 60 * 1000,
    );

    if (reminderTime > new Date()) {
      const reminder = this.eventRemindersRepository.create({
        eventId: event.id,
        userId: event.createdById,
        reminderTime,
        message: `Recordatorio: ${event.title}`,
        type: 'notification',
      });

      await this.eventRemindersRepository.save(reminder);
    }
  }

  private async applyVisibilityFilters(
    queryBuilder: any,
    user: User,
    query: CalendarEventQueryDto,
  ): Promise<void> {
    const publicEvents = 'event.visibility = :publicVisibility';
    const visibilityParams: any = { publicVisibility: CalendarEventVisibility.PUBLIC };

    switch (user.role) {
      case 'admin':
        // Los admins pueden ver todos los eventos
        break;
      case 'teacher':
        // Los profesores pueden ver eventos públicos, para profesores, o creados por ellos
        queryBuilder.andWhere(
          `(${publicEvents} OR event.visibility = :teachersOnly OR event.createdById = :userId OR event.visibility = :classSpecific OR event.visibility = :subjectSpecific)`,
          {
            ...visibilityParams,
            teachersOnly: CalendarEventVisibility.TEACHERS_ONLY,
            classSpecific: CalendarEventVisibility.CLASS_SPECIFIC,
            subjectSpecific: CalendarEventVisibility.SUBJECT_SPECIFIC,
            userId: user.id,
          },
        );
        break;
      case 'student':
        // Los estudiantes pueden ver eventos públicos, para estudiantes, y específicos de su clase/asignatura
        await this.applyStudentSpecificFilters(queryBuilder, user.id, visibilityParams);
        break;
      case 'family':
        // Las familias pueden ver eventos públicos, para familias, y específicos de las clases de sus hijos
        await this.applyFamilySpecificFilters(queryBuilder, user.id, visibilityParams);
        break;
      default:
        queryBuilder.andWhere(publicEvents, visibilityParams);
    }
  }

  private async applyStudentSpecificFilters(
    queryBuilder: any,
    userId: string,
    visibilityParams: any,
  ): Promise<void> {
    // Obtener información del estudiante con relaciones many-to-many correctas
    const student = await this.studentsRepository.findOne({
      where: { user: { id: userId } },
      relations: ['classGroups'],
    });


    if (!student) {
      // Si no es un estudiante, solo mostrar eventos públicos
      queryBuilder.andWhere('event.visibility = :publicVisibility', visibilityParams);
      return;
    }


    // Obtener los IDs de todas las clases y asignaturas del estudiante
    const classGroupIds: string[] = [];
    const subjectIds: string[] = [];

    // Obtener los IDs de los grupos de clase
    student.classGroups?.forEach(classGroup => {
      classGroupIds.push(classGroup.id);
    });

    // Buscar asignaciones de materias para los grupos del estudiante
    if (classGroupIds.length > 0) {
      const subjectAssignments = await this.subjectAssignmentRepository.find({
        where: { classGroup: { id: In(classGroupIds) } },
        relations: ['subject'],
      });

      subjectAssignments.forEach(sa => {
        if (sa.subject && !subjectIds.includes(sa.subject.id)) {
          subjectIds.push(sa.subject.id);
        }
      });
    }


    // Filtro completo para estudiantes usando subconsultas para evitar problemas con LEFT JOINs
    let whereClause = `(
      event.visibility = :publicVisibility
      OR event.visibility = :studentsOnly
      OR (
        event.visibility = :classSpecific
        AND EXISTS (
          SELECT 1 FROM calendar_event_groups ceg
          WHERE ceg."eventId" = event.id
          AND ceg."classGroupId" IN (:...classGroupIds)
        )
      )
      OR (
        event.visibility = :subjectSpecific
        AND EXISTS (
          SELECT 1 FROM calendar_event_subjects ces
          WHERE ces."eventId" = event.id
          AND ces."subjectId" IN (:...subjectIds)
        )
      )
      OR EXISTS (
        SELECT 1 FROM calendar_event_students cest
        WHERE cest."eventId" = event.id
        AND cest."studentId" = :studentId
      )
    )`;

    const params = {
      ...visibilityParams,
      studentsOnly: CalendarEventVisibility.STUDENTS_ONLY,
      classSpecific: CalendarEventVisibility.CLASS_SPECIFIC,
      subjectSpecific: CalendarEventVisibility.SUBJECT_SPECIFIC,
      classGroupIds: classGroupIds.length > 0 ? classGroupIds : [NON_MATCHING_UUID],
      subjectIds: subjectIds.length > 0 ? subjectIds : [NON_MATCHING_UUID],
      studentId: student.id,
    };

    queryBuilder.andWhere(whereClause, params);
  }

  private async applyFamilySpecificFilters(
    queryBuilder: any,
    userId: string,
    visibilityParams: any,
  ): Promise<void> {
    // Obtener los estudiantes asociados a esta familia con relaciones many-to-many correctas
    const familyStudents = await this.familyStudentsRepository.find({
      where: [
        { family: { primaryContact: { id: userId } } },
        { family: { secondaryContact: { id: userId } } }
      ],
      relations: ['student', 'student.classGroups'],
    });

    if (familyStudents.length === 0) {
      // Si no tiene estudiantes asociados, solo mostrar eventos públicos y para familias
      queryBuilder.andWhere(
        `(event.visibility = :publicVisibility OR event.visibility = :familiesOnly)`,
        {
          ...visibilityParams,
          familiesOnly: CalendarEventVisibility.FAMILIES_ONLY,
        },
      );
      return;
    }

    // Obtener todos los IDs de clases y asignaturas de los hijos
    const classGroupIds: string[] = [];
    const subjectIds: string[] = [];
    const studentIds: string[] = [];

    familyStudents.forEach(fs => {
      studentIds.push(fs.student.id);

      fs.student.classGroups?.forEach(classGroup => {
        if (!classGroupIds.includes(classGroup.id)) {
          classGroupIds.push(classGroup.id);
        }
      });
    });

    // Buscar asignaciones de materias para todos los grupos de clase de los hijos
    if (classGroupIds.length > 0) {
      const subjectAssignments = await this.subjectAssignmentRepository.find({
        where: { classGroup: { id: In(classGroupIds) } },
        relations: ['subject'],
      });

      subjectAssignments.forEach(sa => {
        if (sa.subject && !subjectIds.includes(sa.subject.id)) {
          subjectIds.push(sa.subject.id);
        }
      });
    }

    // Filtro completo para familias usando subconsultas para evitar problemas con LEFT JOINs
    let whereClause = `(
      event.visibility = :publicVisibility
      OR event.visibility = :familiesOnly
      OR (
        event.visibility = :classSpecific
        AND EXISTS (
          SELECT 1 FROM calendar_event_groups ceg
          WHERE ceg."eventId" = event.id
          AND ceg."classGroupId" IN (:...classGroupIds)
        )
      )
      OR (
        event.visibility = :subjectSpecific
        AND EXISTS (
          SELECT 1 FROM calendar_event_subjects ces
          WHERE ces."eventId" = event.id
          AND ces."subjectId" IN (:...subjectIds)
        )
      )
      OR EXISTS (
        SELECT 1 FROM calendar_event_students cest
        WHERE cest."eventId" = event.id
        AND cest."studentId" IN (:...studentIds)
      )
    )`;

    const params = {
      ...visibilityParams,
      familiesOnly: CalendarEventVisibility.FAMILIES_ONLY,
      classSpecific: CalendarEventVisibility.CLASS_SPECIFIC,
      subjectSpecific: CalendarEventVisibility.SUBJECT_SPECIFIC,
      classGroupIds: classGroupIds.length > 0 ? classGroupIds : [NON_MATCHING_UUID],
      subjectIds: subjectIds.length > 0 ? subjectIds : [NON_MATCHING_UUID],
      studentIds: studentIds.length > 0 ? studentIds : [NON_MATCHING_UUID],
    };

    queryBuilder.andWhere(whereClause, params);
  }

  private async checkViewPermissions(
    event: CalendarEvent,
    userId: string,
  ): Promise<void> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Verificar permisos de visualización según visibilidad del evento
    if (event.visibility === CalendarEventVisibility.PRIVATE && event.createdById !== userId) {
      throw new ForbiddenException('No tienes permisos para ver este evento');
    }

    if (event.visibility === CalendarEventVisibility.ADMIN_ONLY && user.role !== 'admin') {
      throw new ForbiddenException('Solo los administradores pueden ver este evento');
    }

    // Agregar más validaciones según sea necesario
  }

  private async checkEditPermissions(
    event: CalendarEvent,
    userId: string,
  ): Promise<void> {
    const user = await this.usersRepository.findOne({ where: { id: userId } });
    
    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // Solo el creador o un admin pueden editar
    if (event.createdById !== userId && user.role !== 'admin') {
      throw new ForbiddenException('No tienes permisos para editar este evento');
    }
  }

  // ==================== MÉTODOS ESPECÍFICOS ====================

  async getEventsByDateRange(
    startDate: string,
    endDate: string,
    userId: string,
  ): Promise<CalendarEvent[]> {
    const query: CalendarEventQueryDto = {
      startDate,
      endDate,
      onlyActive: true,
    };

    return this.findAll(query, userId);
  }

  async getUpcomingEvents(userId: string, days: number = 7): Promise<CalendarEvent[]> {
    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + days);

    return this.getEventsByDateRange(
      startDate.toISOString(),
      endDate.toISOString(),
      userId,
    );
  }

  async getEventsByType(
    type: CalendarEventType,
    userId: string,
  ): Promise<CalendarEvent[]> {
    const query: CalendarEventQueryDto = {
      type,
      onlyActive: true,
    };

    return this.findAll(query, userId);
  }

  async getEventsByStudent(
    studentId: string,
    userId: string,
  ): Promise<CalendarEvent[]> {
    const query: CalendarEventQueryDto = {
      studentId,
      onlyActive: true,
    };

    return this.findAll(query, userId);
  }

  async getTeacherClassEvents(userId: string): Promise<CalendarEvent[]> {
    // Find teacher by user ID
    const teacher = await this.teachersRepository.findOne({
      where: { user: { id: userId } },
      relations: ['subjectAssignments', 'subjectAssignments.classGroup'],
    });

    if (!teacher) {
      throw new NotFoundException('Profesor no encontrado');
    }

    // Get class group IDs for this teacher
    const classGroupIds = teacher.subjectAssignments?.map(sa => sa.classGroup.id) || [];

    if (classGroupIds.length === 0) {
      return [];
    }

    // Filter events for teacher's classes
    const query: CalendarEventQueryDto = {
      visibility: CalendarEventVisibility.CLASS_SPECIFIC,
      onlyActive: true,
    };

    const allEvents = await this.findAll(query, userId);

    // Filter events that belong to teacher's classes
    return allEvents.filter(event => 
      event.eventGroups?.some(eg => classGroupIds.includes(eg.classGroup.id))
    );
  }

  // ==================== ADMIN METHODS ====================

  async getAdminStatistics() {
    const totalEvents = await this.calendarEventsRepository.count();
    
    const eventsByType = await this.calendarEventsRepository
      .createQueryBuilder('event')
      .select('event.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .groupBy('event.type')
      .getRawMany();

    const eventsByVisibility = await this.calendarEventsRepository
      .createQueryBuilder('event')
      .select('event.visibility', 'visibility')
      .addSelect('COUNT(*)', 'count')
      .groupBy('event.visibility')
      .getRawMany();

    const upcomingEvents = await this.calendarEventsRepository.count({
      where: {
        startDate: Between(new Date(), new Date(Date.now() + 30 * 24 * 60 * 60 * 1000))
      }
    });

    const recentEvents = await this.calendarEventsRepository.count({
      where: {
        createdAt: Between(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), new Date())
      }
    });

    return {
      totalEvents,
      upcomingEvents,
      recentEvents,
      eventsByType: eventsByType.map(item => ({
        type: item.type,
        count: parseInt(item.count)
      })),
      eventsByVisibility: eventsByVisibility.map(item => ({
        visibility: item.visibility,
        count: parseInt(item.count)
      })),
      // El calendario no registra confirmaciones ni asistencia a eventos, por lo
      // que no existe una fuente válida con la que calcular participación.
      participationRate: null,
    };
  }

  async getEventTemplates(): Promise<CalendarEventTemplate[]> {
    // Plantillas reales, persistidas en calendar_event_templates (ver
    // migración CreateCalendarEventTemplates). El seed de las 4 plantillas
    // legacy se hace una sola vez desde la propia migración, no aquí.
    return this.eventTemplatesRepository.find({
      order: { createdAt: 'ASC' },
    });
  }

  async createEventTemplate(
    templateData: CreateEventTemplateDto,
    userId: string,
  ): Promise<CalendarEventTemplate> {
    const template = this.eventTemplatesRepository.create({
      ...templateData,
      createdBy: userId,
    });

    return this.eventTemplatesRepository.save(template);
  }

  async updateEventTemplate(
    id: string,
    templateData: UpdateEventTemplateDto,
  ): Promise<CalendarEventTemplate> {
    const template = await this.eventTemplatesRepository.findOne({ where: { id } });

    if (!template) {
      throw new NotFoundException(`Plantilla con ID ${id} no encontrada`);
    }

    await this.eventTemplatesRepository.update(id, templateData);

    return this.eventTemplatesRepository.findOne({ where: { id } });
  }

  async removeEventTemplate(id: string): Promise<{ message: string }> {
    const result = await this.eventTemplatesRepository.delete(id);

    if (!result.affected) {
      throw new NotFoundException(`Plantilla con ID ${id} no encontrada`);
    }

    return { message: 'Plantilla eliminada exitosamente' };
  }

  async bulkImportEvents(importData: any, userId: string) {
    const { events } = importData;
    const results = {
      imported: 0,
      errors: [],
      total: events?.length || 0
    };

    if (!events || !Array.isArray(events)) {
      throw new BadRequestException('Se requiere un array de eventos para importar');
    }

    for (let i = 0; i < events.length; i++) {
      try {
        const eventData = events[i];
        await this.create(eventData, userId);
        results.imported++;
      } catch (error) {
        results.errors.push({
          row: i + 1,
          error: error.message || 'Error desconocido'
        });
      }
    }

    return results;
  }

  async exportEvents(filters: any) {
    const query = this.calendarEventsRepository.createQueryBuilder('event')
      .leftJoinAndSelect('event.createdBy', 'createdBy')
      .leftJoinAndSelect('createdBy.profile', 'profile')
      .leftJoinAndSelect('event.eventGroups', 'eventGroups')
      .leftJoinAndSelect('eventGroups.classGroup', 'classGroup')
      .leftJoinAndSelect('event.eventSubjects', 'eventSubjects')
      .leftJoinAndSelect('eventSubjects.subject', 'subject');

    if (filters.startDate) {
      query.andWhere('event.startDate >= :startDate', { startDate: filters.startDate });
    }

    if (filters.endDate) {
      query.andWhere('event.endDate <= :endDate', { endDate: filters.endDate });
    }

    if (filters.type) {
      query.andWhere('event.type = :type', { type: filters.type });
    }

    if (filters.visibility) {
      query.andWhere('event.visibility = :visibility', { visibility: filters.visibility });
    }

    const events = await query.getMany();

    // Transform events for export
    const exportData = events.map(event => ({
      id: event.id,
      title: event.title,
      description: event.description,
      type: event.type,
      visibility: event.visibility,
      startDate: event.startDate,
      endDate: event.endDate,
      location: event.location,
      createdBy: event.createdBy?.profile?.firstName + ' ' + event.createdBy?.profile?.lastName,
      classGroups: event.eventGroups?.map(eg => eg.classGroup.name).join(', ') || '',
      subjects: event.eventSubjects?.map(es => es.subject.name).join(', ') || '',
      createdAt: event.createdAt
    }));

    return {
      data: exportData,
      filename: `calendario_eventos_${new Date().toISOString().split('T')[0]}.xlsx`,
      totalEvents: exportData.length
    };
  }

  // ==================== DEBUG METHODS ====================

  async debugUserContext(userId: string) {
    const user = await this.usersRepository.findOne({
      where: { id: userId },
      relations: ['profile'],
    });

    if (!user) {
      return { error: 'Usuario no encontrado' };
    }

    let contextInfo: any = {
      user: {
        id: user.id,
        role: user.role,
        profile: {
          firstName: user.profile?.firstName,
          lastName: user.profile?.lastName,
        },
      },
    };

    // Si es estudiante, obtener información de clases y asignaturas (relación many-to-many)
    if (user.role === 'student') {
      const student = await this.studentsRepository.findOne({
        where: { user: { id: userId } },
        relations: ['classGroups'],
      });

      if (student) {
        // Obtener asignaciones de materias para los grupos del estudiante
        const classGroupIds = student.classGroups?.map(cg => cg.id) || [];
        let subjectAssignments: any[] = [];

        if (classGroupIds.length > 0) {
          subjectAssignments = await this.subjectAssignmentRepository.find({
            where: { classGroup: { id: In(classGroupIds) } },
            relations: ['subject', 'classGroup'],
          });
        }

        contextInfo.student = {
          id: student.id,
          classGroups: student.classGroups?.map(classGroup => ({
            id: classGroup.id,
            name: classGroup.name,
            subjectAssignments: subjectAssignments
              .filter(sa => sa.classGroup.id === classGroup.id)
              .map(sa => ({
                subject: {
                  id: sa.subject.id,
                  name: sa.subject.name,
                },
              })),
          })) || [],
        };
      }
    }

    // Si es familia, obtener información de los hijos (relación many-to-many)
    if (user.role === 'family') {
      const familyStudents = await this.familyStudentsRepository.find({
        where: [
          { family: { primaryContact: { id: userId } } },
          { family: { secondaryContact: { id: userId } } }
        ],
        relations: ['student', 'student.user', 'student.user.profile', 'student.classGroups'],
      });

      // Obtener todas las asignaciones de materias para los estudiantes de la familia
      const allClassGroupIds = familyStudents.flatMap(fs =>
        fs.student.classGroups?.map(cg => cg.id) || []
      );

      let familySubjectAssignments: any[] = [];
      if (allClassGroupIds.length > 0) {
        familySubjectAssignments = await this.subjectAssignmentRepository.find({
          where: { classGroup: { id: In(allClassGroupIds) } },
          relations: ['subject', 'classGroup'],
        });
      }

      contextInfo.family = {
        students: familyStudents.map(fs => ({
          id: fs.student.id,
          name: `${fs.student.user?.profile?.firstName} ${fs.student.user?.profile?.lastName}`,
          classGroups: fs.student.classGroups?.map(classGroup => ({
            id: classGroup.id,
            name: classGroup.name,
            subjectAssignments: familySubjectAssignments
              .filter(sa => sa.classGroup.id === classGroup.id)
              .map(sa => ({
                subject: {
                  id: sa.subject.id,
                  name: sa.subject.name,
                },
              })),
          })) || [],
        })),
      };
    }

    // Si es profesor, obtener información de las clases que enseña
    if (user.role === 'teacher') {
      const teacher = await this.teachersRepository.findOne({
        where: { user: { id: userId } },
        relations: ['subjectAssignments', 'subjectAssignments.classGroup', 'subjectAssignments.subject'],
      });

      if (teacher) {
        contextInfo.teacher = {
          id: teacher.id,
          subjectAssignments: teacher.subjectAssignments?.map(sa => ({
            classGroup: {
              id: sa.classGroup.id,
              name: sa.classGroup.name,
            },
            subject: {
              id: sa.subject.id,
              name: sa.subject.name,
            },
          })) || [],
        };
      }
    }

    return contextInfo;
  }
}
