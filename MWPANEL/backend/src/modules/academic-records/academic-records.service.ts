import { Injectable, NotFoundException, BadRequestException, Inject, forwardRef } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AcademicRecord } from './entities/academic-record.entity';
import { AcademicRecordEntry } from './entities/academic-record-entry.entity';
import { AcademicRecordGrade } from './entities/academic-record-grade.entity';
import { RecordStatus, EntryType, AcademicPeriod } from './entities/academic-record.types';
import { Student } from '../students/entities/student.entity';
import { AcademicYear as AcademicYearEntity } from '../students/entities/academic-year.entity';
import { SubjectAssignment } from '../students/entities/subject-assignment.entity';
import { SettingsService } from '../settings/settings.service';
import { AcademicRecordsSyncService } from './services/academic-records-sync.service';
import { ExpedienteBuilderService } from './services/expediente-builder.service';
import { GradesService } from '../grades/grades.service';
import { UserRole } from '../users/entities/user.entity';
import {
  CreateAcademicRecordDto,
  UpdateAcademicRecordDto,
  CreateAcademicRecordEntryDto,
  UpdateAcademicRecordEntryDto,
  CreateAcademicRecordGradeDto,
  UpdateAcademicRecordGradeDto,
  AcademicRecordQueryDto,
} from './dto/academic-record.dto';

@Injectable()
export class AcademicRecordsService {
  constructor(
    @InjectRepository(AcademicRecord)
    private academicRecordsRepository: Repository<AcademicRecord>,
    @InjectRepository(AcademicRecordEntry)
    private entriesRepository: Repository<AcademicRecordEntry>,
    @InjectRepository(AcademicRecordGrade)
    private gradesRepository: Repository<AcademicRecordGrade>,
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    @InjectRepository(AcademicYearEntity)
    private academicYearEntityRepo: Repository<AcademicYearEntity>,
    @InjectRepository(SubjectAssignment)
    private subjectAssignmentRepo: Repository<SubjectAssignment>,
    private settingsService: SettingsService,
    @Inject(forwardRef(() => AcademicRecordsSyncService))
    private syncService: AcademicRecordsSyncService,
    @Inject(forwardRef(() => ExpedienteBuilderService))
    private readonly expedienteBuilder: ExpedienteBuilderService,
    @Inject(forwardRef(() => GradesService))
    private readonly gradesService: GradesService,
  ) {}

  /**
   * Año actual (isCurrent=true), con id y nombre. Reutiliza el repo de AcademicYear
   * ya inyectado en este servicio (evita depender de CurrentAcademicYearService, que
   * solo expone el id, y evita añadir un import adicional de AcademicYearsModule —
   * que ya importa este propio módulo, lo que agravaría el ciclo).
   */
  private async getCurrentYearNameAndId(): Promise<{ id: string; name: string } | null> {
    try {
      const y = await this.academicYearEntityRepo.findOne({
        where: { isCurrent: true, isArchived: false },
      });
      return y ? { id: y.id, name: y.name } : null;
    } catch {
      return null;
    }
  }

  /**
   * RGPD: resuelve el id de alumno a partir de su número de matrícula.
   * Usado para scopear la descarga de boletines por nombre de fichero.
   */
  async findStudentIdByEnrollment(enrollmentNumber: string): Promise<string | null> {
    if (!enrollmentNumber) return null;
    const student = await this.studentsRepository.findOne({
      where: { enrollmentNumber },
      select: ['id'],
    });
    return student?.id ?? null;
  }

  /**
   * Vista operativa para la centralita de expedientes. Devuelve una fila por alumno,
   * también cuando todavía no existe expediente, para que administración pueda
   * detectar ausencias y expedientes incompletos sin hacer una petición por alumno.
   */
  async getAdminHub(academicYear?: string): Promise<{
    academicYear: string | null;
    summary: { students: number; withRecord: number; missingRecord: number; incomplete: number; promoted: number };
    rows: Array<Record<string, unknown>>;
  }> {
    await this.checkModuleEnabled();
    const current = await this.getCurrentYearNameAndId();
    const year = academicYear?.trim() || current?.name || null;

    const students = await this.studentsRepository.find({
      relations: ['user', 'user.profile', 'educationalLevel', 'course', 'classGroups', 'classGroups.academicYear'],
    });
    const studentIds = students.map((student) => student.id);
    const records = year && studentIds.length
      ? await this.academicRecordsRepository.find({
          where: { studentId: In(studentIds), academicYear: year, isActive: true },
          relations: ['entries'],
        })
      : [];
    const byStudent = new Map(records.map((record) => [record.studentId, record]));

    const rows = students.map((student) => {
      const record = byStudent.get(student.id);
      const activeEntries = (record?.entries || []).filter((entry) => entry.isActive);
      const annualEntries = activeEntries.filter((entry) => entry.period === AcademicPeriod.ANNUAL);
      const group = (student.classGroups || []).find((item) => !year || item.academicYear?.name === year)
        || student.classGroups?.[0];
      const firstName = student.user?.profile?.firstName || '';
      const lastName = student.user?.profile?.lastName || '';
      const hasRecord = !!record;
      const incomplete = !hasRecord || annualEntries.length === 0;
      return {
        studentId: student.id,
        studentName: `${firstName} ${lastName}`.trim() || 'Alumno sin nombre',
        enrollmentNumber: student.enrollmentNumber,
        educationalLevel: student.educationalLevel?.name || null,
        course: student.course?.name || null,
        classGroup: group?.name || null,
        recordId: record?.id || null,
        status: record?.status || null,
        finalGPA: record?.finalGPA ?? null,
        isPromoted: record?.isPromoted ?? false,
        absences: record?.absences ?? 0,
        tardiness: record?.tardiness ?? 0,
        observations: record?.observations || null,
        promotionNotes: record?.promotionNotes || null,
        entriesCount: activeEntries.length,
        annualEntriesCount: annualEntries.length,
        hasRecord,
        incomplete,
        updatedAt: record?.updatedAt || null,
      };
    }).sort((a, b) => String(a.studentName).localeCompare(String(b.studentName), 'es'));

    return {
      academicYear: year,
      summary: {
        students: rows.length,
        withRecord: rows.filter((row) => row.hasRecord).length,
        missingRecord: rows.filter((row) => !row.hasRecord).length,
        incomplete: rows.filter((row) => row.incomplete).length,
        promoted: rows.filter((row) => row.isPromoted).length,
      },
      rows,
    };
  }

  // ==================== ACADEMIC RECORDS ====================

  async createRecord(createDto: CreateAcademicRecordDto): Promise<AcademicRecord> {
    // Verificar si el módulo está habilitado
    await this.checkModuleEnabled();

    // Verificar que el estudiante existe
    const student = await this.studentsRepository.findOne({
      where: { id: createDto.studentId },
    });

    if (!student) {
      throw new NotFoundException('Estudiante no encontrado');
    }

    // Verificar que no existe ya un expediente para este año
    const existing = await this.academicRecordsRepository.findOne({
      where: {
        studentId: createDto.studentId,
        academicYear: createDto.academicYear,
        isActive: true,
      },
    });

    if (existing) {
      throw new BadRequestException('Ya existe un expediente académico para este estudiante en el año especificado');
    }

    const ay = await this.academicYearEntityRepo.findOne({ where: { name: createDto.academicYear as any } });
    const record = this.academicRecordsRepository.create({
      ...createDto,
      academicYearId: ay?.id ?? null,
      startDate: createDto.startDate ? new Date(createDto.startDate) : null,
      endDate: createDto.endDate ? new Date(createDto.endDate) : null,
    });

    return this.academicRecordsRepository.save(record);
  }

  async findStudentRecords(
    studentId: string,
    query: AcademicRecordQueryDto,
    requester?: { userId: string; role: UserRole }
  ): Promise<{ records: AcademicRecord[]; total: number }> {
    await this.checkModuleEnabled();

    const page = parseInt(query.page || '1');
    const limit = parseInt(query.limit || '10');
    const offset = (page - 1) * limit;

    const queryBuilder = this.academicRecordsRepository.createQueryBuilder('record')
      .leftJoinAndSelect('record.student', 'student')
      .leftJoinAndSelect('student.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('student.educationalLevel', 'educationalLevel')
      .leftJoinAndSelect('record.entries', 'entries')
      .leftJoinAndSelect('entries.subjectAssignment', 'subjectAssignment')
      .leftJoinAndSelect('subjectAssignment.subject', 'subject')
      .leftJoinAndSelect('subject.course', 'subjectCourse')
      .where('record.studentId = :studentId', { studentId })
      .andWhere('record.isActive = :isActive', { isActive: true });

    if (query.academicYear) {
      queryBuilder.andWhere('record.academicYear = :academicYear', { academicYear: query.academicYear });
    }

    if (query.status) {
      queryBuilder.andWhere('record.status = :status', { status: query.status });
    }

    queryBuilder.orderBy('record.academicYear', 'DESC');

    const [records, total] = await queryBuilder
      .take(limit)
      .skip(offset)
      .getManyAndCount();

    // Derivación en vivo (año activo únicamente): sobrescribe en memoria el numericValue
    // de las entries del registro del año actual con la media viva por asignatura, para
    // que coincida con Calificaciones. No se persiste (sin .save()). Fail-soft: si algo
    // falla, se deja el snapshot tal cual. Años cerrados/no actuales: intactos.
    const current = await this.getCurrentYearNameAndId();
    const isCurrentYear = !!current && !!query.academicYear && (query.academicYear || '').trim() === (current.name || '').trim();
    if (isCurrentYear && requester?.userId && records.length > 0) {
      try {
        const g = await this.gradesService.getStudentGrades(studentId, requester.userId, requester.role, current.id);
        const bySubject = new Map<string, number>();
        for (const sg of g?.subjectGrades || []) {
          const n = Number(sg.averageGrade);
          if (Number.isFinite(n)) bySubject.set(sg.subjectId, Math.round(n * 100) / 100);
        }
        for (const rec of records) {
          for (const e of rec.entries || []) {
            const subjId = e.subjectAssignment?.subject?.id;
            if (subjId && bySubject.has(subjId)) {
              e.numericValue = bySubject.get(subjId)!;
            }
          }
        }
      } catch {
        // fail-soft: deja el snapshot
      }
    }

    return { records, total };
  }

  async findRecordById(id: string): Promise<AcademicRecord> {
    await this.checkModuleEnabled();

    const record = await this.academicRecordsRepository.findOne({
      where: { id, isActive: true },
      relations: [
        'student',
        'student.user',
        'student.user.profile',
        'student.classGroups',
        'entries',
        'entries.subjectAssignment',
        'entries.subjectAssignment.subject',
        'entries.grades',
      ],
    });

    if (!record) {
      throw new NotFoundException('Expediente académico no encontrado');
    }

    return record;
  }

  async updateRecord(id: string, updateDto: UpdateAcademicRecordDto): Promise<AcademicRecord> {
    await this.checkModuleEnabled();

    const record = await this.findRecordById(id);

    Object.assign(record, updateDto);

    // Recalcular promedio si se actualizaron las entradas
    if (updateDto.finalGPA === undefined) {
      record.finalGPA = await this.calculateGPA(record);
    }

    return this.academicRecordsRepository.save(record);
  }

  async deleteRecord(id: string): Promise<void> {
    await this.checkModuleEnabled();

    const record = await this.findRecordById(id);
    record.isActive = false;
    await this.academicRecordsRepository.save(record);
  }

  // ==================== ACADEMIC RECORD ENTRIES ====================

  async createEntry(createDto: CreateAcademicRecordEntryDto): Promise<AcademicRecordEntry> {
    await this.checkModuleEnabled();

    // Verificar que el expediente existe
    const record = await this.findRecordById(createDto.academicRecordId);

    const entry = this.entriesRepository.create({
      ...createDto,
      entryDate: new Date(createDto.entryDate),
    });

    const saved = await this.entriesRepository.save(entry);

    // Recalcular GPA del expediente
    if (entry.type === EntryType.ACADEMIC) {
      await this.recalculateRecordGPA(record.id);
    }

    return this.findEntryById(saved.id);
  }

  async findEntryById(id: string): Promise<AcademicRecordEntry> {
    const entry = await this.entriesRepository.findOne({
      where: { id, isActive: true },
      relations: [
        'academicRecord',
        'subjectAssignment',
        'subjectAssignment.subject',
        'grades',
      ],
    });

    if (!entry) {
      throw new NotFoundException('Entrada del expediente no encontrada');
    }

    return entry;
  }

  async updateEntry(id: string, updateDto: UpdateAcademicRecordEntryDto): Promise<AcademicRecordEntry> {
    await this.checkModuleEnabled();

    const entry = await this.findEntryById(id);

    Object.assign(entry, updateDto);
    await this.entriesRepository.save(entry);

    // Recalcular GPA si es una entrada académica
    if (entry.type === EntryType.ACADEMIC) {
      await this.recalculateRecordGPA(entry.academicRecordId);
    }

    return this.findEntryById(id);
  }

  async deleteEntry(id: string): Promise<void> {
    await this.checkModuleEnabled();

    const entry = await this.findEntryById(id);
    entry.isActive = false;
    await this.entriesRepository.save(entry);

    // Recalcular GPA si es una entrada académica
    if (entry.type === EntryType.ACADEMIC) {
      await this.recalculateRecordGPA(entry.academicRecordId);
    }
  }

  // ==================== ACADEMIC RECORD GRADES ====================

  async createGrade(createDto: CreateAcademicRecordGradeDto): Promise<AcademicRecordGrade> {
    await this.checkModuleEnabled();

    // Verificar que la entrada existe
    const entry = await this.findEntryById(createDto.entryId);

    const grade = this.gradesRepository.create({
      ...createDto,
      gradeDate: new Date(createDto.gradeDate),
      dueDate: createDto.dueDate ? new Date(createDto.dueDate) : null,
    });

    const saved = await this.gradesRepository.save(grade);

    // Recalcular GPA
    await this.recalculateRecordGPA(entry.academicRecordId);

    return this.findGradeById(saved.id);
  }

  async findGradeById(id: string): Promise<AcademicRecordGrade> {
    const grade = await this.gradesRepository.findOne({
      where: { id, isActive: true },
      relations: ['entry', 'entry.academicRecord'],
    });

    if (!grade) {
      throw new NotFoundException('Calificación no encontrada');
    }

    return grade;
  }

  async updateGrade(id: string, updateDto: UpdateAcademicRecordGradeDto): Promise<AcademicRecordGrade> {
    await this.checkModuleEnabled();

    const grade = await this.findGradeById(id);

    Object.assign(grade, updateDto);
    await this.gradesRepository.save(grade);

    // Recalcular GPA
    await this.recalculateRecordGPA(grade.entry.academicRecordId);

    return this.findGradeById(id);
  }

  async deleteGrade(id: string): Promise<void> {
    await this.checkModuleEnabled();

    const grade = await this.findGradeById(id);
    grade.isActive = false;
    await this.gradesRepository.save(grade);

    // Recalcular GPA
    await this.recalculateRecordGPA(grade.entry.academicRecordId);
  }

  // ==================== STATISTICS ====================

  async getStudentStatistics(
    studentId: string,
    academicYear?: string,
    requester?: { userId: string; role: UserRole }
  ): Promise<any> {
    await this.checkModuleEnabled();

    const queryBuilder = this.academicRecordsRepository.createQueryBuilder('record')
      .leftJoinAndSelect('record.entries', 'entries')
      .leftJoinAndSelect('entries.grades', 'grades')
      .where('record.studentId = :studentId', { studentId })
      .andWhere('record.isActive = :isActive', { isActive: true });

    if (academicYear) {
      queryBuilder.andWhere('record.academicYear = :academicYear', { academicYear });
    }

    const records = await queryBuilder.getMany();

    // Derivación en vivo del GPA (año activo únicamente): mismo origen que Calificaciones
    // (GradesService.getStudentGrades). Años cerrados o no especificados: snapshot intacto.
    // Fail-soft: si la llamada en vivo falla, cae al finalGPA guardado (comportamiento actual).
    const current = await this.getCurrentYearNameAndId();
    const isCurrentYear = !!current && !!academicYear && (academicYear || '').trim() === (current.name || '').trim();
    let liveAverageGPA: number | null = null;
    if (isCurrentYear && requester?.userId) {
      try {
        const g = await this.gradesService.getStudentGrades(studentId, requester.userId, requester.role, current.id);
        const n = Number(g?.summary?.overallAverage);
        liveAverageGPA = Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
      } catch {
        liveAverageGPA = null;
      }
    }

    if (records.length === 0) {
      return {
        totalRecords: 0,
        averageGPA: liveAverageGPA !== null ? liveAverageGPA : 0,
        totalCredits: 0,
        completedCredits: 0,
        attendanceRate: 0,
      };
    }

    const totalRecords = records.length;
    const totalGPA = records.reduce((sum, record) => sum + (record.finalGPA || 0), 0);
    const averageGPA = totalGPA / totalRecords;
    const totalCredits = records.reduce((sum, record) => sum + (record.totalCredits || 0), 0);
    const completedCredits = records.reduce((sum, record) => sum + (record.completedCredits || 0), 0);
    const averageAttendance = records.reduce((sum, record) => sum + record.attendancePercentage, 0) / totalRecords;

    return {
      totalRecords,
      averageGPA: liveAverageGPA !== null ? liveAverageGPA : Math.round(averageGPA * 100) / 100,
      totalCredits,
      completedCredits,
      attendanceRate: Math.round(averageAttendance),
    };
  }

  // ==================== UTILITIES ====================

  private async calculateGPA(record: AcademicRecord): Promise<number> {
    const entries = await this.entriesRepository.find({
      where: {
        academicRecordId: record.id,
        type: EntryType.ACADEMIC,
        isActive: true,
        period: AcademicPeriod.ANNUAL,
      },
      relations: ['grades'],
    });

    if (entries.length === 0) return 0;

    let totalWeightedPoints = 0;
    let totalWeights = 0;

    entries.forEach(entry => {
      if (entry.grades && entry.grades.length > 0) {
        entry.grades.forEach(grade => {
          if (!grade.isDropped && grade.isActive) {
            const weight = grade.weight || 1;
            totalWeightedPoints += grade.percentage * weight;
            totalWeights += weight;
          }
        });
      } else if (entry.numericValue !== null && entry.numericValue !== undefined) {
        const weight = entry.credits || 1;
        totalWeightedPoints += entry.numericValue * weight;
        totalWeights += weight;
      }
    });

    return totalWeights > 0 ? Math.round((totalWeightedPoints / totalWeights) * 100) / 100 : 0;
  }

  private async recalculateRecordGPA(recordId: string): Promise<void> {
    const record = await this.academicRecordsRepository.findOne({
      where: { id: recordId },
    });

    if (record) {
      record.finalGPA = await this.calculateGPA(record);
      await this.academicRecordsRepository.save(record);
    }
  }

  private async checkModuleEnabled(): Promise<void> {
    const isEnabled = await this.settingsService.isModuleEnabled('expedientes');
    if (!isEnabled) {
      throw new NotFoundException('El módulo de expedientes académicos no está habilitado');
    }
  }

  // ==================== PUBLIC HELPERS FOR SYNC ====================

  async findOrCreateRecord(studentId: string, academicYear: string): Promise<AcademicRecord> {
    await this.checkModuleEnabled();
    let record = await this.academicRecordsRepository.findOne({
      where: { studentId, academicYear, isActive: true },
    });
    if (!record) {
      record = await this.createRecord({ studentId, academicYear, status: RecordStatus.ACTIVE });
    }
    return record;
  }

  async recomputeGPA(recordId: string): Promise<void> {
    await this.recalculateRecordGPA(recordId);
  }

  // ==================== INTEGRATION WITH EVALUATIONS ====================

  async syncFromEvaluations(studentId: string, academicYear: string): Promise<AcademicRecord> {
    await this.checkModuleEnabled();
    const ay = await this.academicYearEntityRepo.findOne({ where: { name: academicYear as any } });
    if (ay) {
      await this.expedienteBuilder.buildForStudentYear(studentId, ay.id);
    }
    return this.findOrCreateRecord(studentId, academicYear);
  }

  async syncClassByYearName(subjectAssignmentId: string, academicYearName: string): Promise<{ students: number; entries: number }> {
    await this.checkModuleEnabled();
    const ay = await this.academicYearEntityRepo.findOne({ where: { name: academicYearName as any } });
    if (!ay) return { students: 0, entries: 0 };
    // Strict per-class: only rebuild the students of THIS subjectAssignment, not the whole year.
    const assignment: SubjectAssignment | null = await this.subjectAssignmentRepo.findOne({
      where: { id: subjectAssignmentId },
      relations: ['classGroups', 'classGroups.students'],
    });
    const students = [
      ...new Map(
        (assignment?.classGroups ?? [])
          .flatMap((g) => g.students || [])
          .map((s) => [s.id, s])
      ).values(),
    ];
    let entries = 0;
    let built = 0;
    for (const s of students) {
      try {
        const r = await this.expedienteBuilder.buildForStudentYear(s.id, ay.id);
        entries += r.entries;
        built++;
      } catch { /* saltar alumno con datos inconsistentes */ }
    }
    return { students: students.length, entries: built };
  }

  async buildYear(academicYearId: string): Promise<{ students: number; records: number }> {
    await this.checkModuleEnabled();
    return this.expedienteBuilder.buildYear(academicYearId);
  }
}
