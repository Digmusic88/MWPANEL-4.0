import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { TeacherStudentAccess } from './entities/teacher-student-access.entity';
import {
  CreateAccessDto,
  UpdateAccessDto,
  QueryAccessDto,
  BulkAssignAllDto,
  BulkAssignDto,
} from './dto/teacher-student-access.dto';

const ACCESS_TYPE_LABELS: Record<string, string> = {
  read: 'Solo lectura',
  write: 'Lectura y escritura',
  full: 'Acceso completo',
};

const REASON_LABELS: Record<string, string> = {
  tutor: 'Tutor',
  support: 'Apoyo educativo',
  coordinator: 'Coordinador',
  counselor: 'Orientador',
  substitute: 'Sustituto',
  special_needs: 'Necesidades especiales',
  admin_override: 'Asignación administrativa',
  other: 'Otro',
};

@Injectable()
export class TeacherStudentAccessService {
  constructor(
    @InjectRepository(TeacherStudentAccess)
    private readonly repo: Repository<TeacherStudentAccess>,
  ) {}

  private async assertAssignableContext(
    manager: EntityManager,
    teacherId: string,
    academicYearId: string,
    studentIds: string[],
  ): Promise<void> {
    const teacherRows = await manager.query(
      `SELECT t.id
       FROM teachers t
       JOIN users u ON u.id = t."userId"
       WHERE t.id = $1 AND u."isActive" = true
       FOR SHARE`,
      [teacherId],
    );
    if (!teacherRows[0]) throw new NotFoundException('El profesor no existe o no está activo');

    const yearRows = await manager.query(
      `SELECT id FROM academic_years
       WHERE id = $1 AND "isArchived" = false
       FOR SHARE`,
      [academicYearId],
    );
    if (!yearRows[0]) throw new ConflictException('El curso académico no existe o está archivado');

    const uniqueStudentIds = [...new Set(studentIds)];
    const activeStudentRows = uniqueStudentIds.length
      ? await manager.query(
          `SELECT st.id
           FROM students st
           JOIN users u ON u.id = st."userId"
           WHERE st.id = ANY($1::uuid[]) AND u."isActive" = true
           FOR SHARE`,
          [uniqueStudentIds],
        )
      : [];
    if (activeStudentRows.length !== uniqueStudentIds.length) {
      throw new NotFoundException('Uno o más alumnos no existen o no están activos');
    }
  }

  private async assignStudentIds(
    manager: EntityManager,
    dto: Pick<BulkAssignDto, 'teacherId' | 'academicYearId' | 'accessType' | 'reason' | 'notes'>,
    studentIds: string[],
    grantedById: string,
  ): Promise<{ created: number; skipped: number; total: number; ids: string[] }> {
    const uniqueStudentIds = [...new Set(studentIds)];
    await this.assertAssignableContext(manager, dto.teacherId, dto.academicYearId, uniqueStudentIds);
    if (!uniqueStudentIds.length) return { created: 0, skipped: 0, total: 0, ids: [] };

    const rows: Array<{ id: string }> = await manager.query(
      `INSERT INTO teacher_student_access
         ("teacherId", "studentId", "academicYearId", "accessType", reason, notes,
          "isActive", "expiresAt", "grantedById", "createdAt", "updatedAt")
       SELECT $1, student_id, $3, $4, $5, $6, true, NULL, $7, now(), now()
       FROM unnest($2::uuid[]) AS requested(student_id)
       ON CONFLICT ("teacherId", "studentId", "academicYearId") DO UPDATE
         SET "isActive" = true,
             "accessType" = EXCLUDED."accessType",
             reason = EXCLUDED.reason,
             notes = EXCLUDED.notes,
             "expiresAt" = NULL,
             "grantedById" = EXCLUDED."grantedById",
             "updatedAt" = now()
       WHERE teacher_student_access."isActive" = false
       RETURNING id`,
      [
        dto.teacherId,
        uniqueStudentIds,
        dto.academicYearId,
        dto.accessType ?? 'read',
        dto.reason ?? 'admin_override',
        dto.notes ?? null,
        grantedById,
      ],
    );
    return {
      created: rows.length,
      skipped: uniqueStudentIds.length - rows.length,
      total: uniqueStudentIds.length,
      ids: rows.map((row) => row.id),
    };
  }

  private formatAccess(access: TeacherStudentAccess) {
    const now = new Date();
    const isExpired = access.expiresAt ? new Date(access.expiresAt) < now : false;
    const isValid = access.isActive && !isExpired;

    return {
      ...access,
      accessTypeLabel: ACCESS_TYPE_LABELS[access.accessType] || access.accessType,
      reasonLabel: REASON_LABELS[access.reason] || access.reason,
      isExpired,
      isValid,
      teacher: access.teacher
        ? {
            id: access.teacher.id,
            firstName: (access.teacher.user as any)?.profile?.firstName || '',
            lastName: (access.teacher.user as any)?.profile?.lastName || '',
            email: (access.teacher.user as any)?.email || '',
            photoUrl: (access.teacher.user as any)?.profile?.avatarUrl || null,
          }
        : null,
      student: access.student
        ? {
            id: access.student.id,
            enrollmentNumber: (access.student as any).enrollmentNumber,
            firstName: (access.student.user as any)?.profile?.firstName || '',
            lastName: (access.student.user as any)?.profile?.lastName || '',
            photoUrl: (access.student.user as any)?.profile?.avatarUrl || null,
          }
        : null,
      academicYear: access.academicYear
        ? { id: access.academicYear.id, name: (access.academicYear as any).name }
        : null,
      grantedBy: access.grantedBy
        ? {
            id: access.grantedBy.id,
            firstName: (access.grantedBy as any)?.profile?.firstName || '',
            lastName: (access.grantedBy as any)?.profile?.lastName || '',
          }
        : null,
    };
  }

  private baseQuery() {
    return this.repo
      .createQueryBuilder('access')
      .leftJoinAndSelect('access.teacher', 'teacher')
      .leftJoinAndSelect('teacher.user', 'teacherUser')
      .leftJoinAndSelect('teacherUser.profile', 'teacherProfile')
      .leftJoinAndSelect('access.student', 'student')
      .leftJoinAndSelect('student.user', 'studentUser')
      .leftJoinAndSelect('studentUser.profile', 'studentProfile')
      .leftJoinAndSelect('access.academicYear', 'academicYear')
      .leftJoinAndSelect('access.grantedBy', 'grantedBy')
      .leftJoinAndSelect('grantedBy.profile', 'grantedByProfile');
  }

  async create(dto: CreateAccessDto, grantedById: string): Promise<any> {
    const result = await this.repo.manager.transaction(async (manager) => {
      await this.assertAssignableContext(manager, dto.teacherId, dto.academicYearId, [dto.studentId]);
      const rows: Array<{ id: string }> = await manager.query(
        `INSERT INTO teacher_student_access
           ("teacherId", "studentId", "academicYearId", "accessType", reason, notes,
            "isActive", "expiresAt", "grantedById", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, now(), now())
         ON CONFLICT ("teacherId", "studentId", "academicYearId") DO UPDATE
           SET "isActive" = true,
               "accessType" = EXCLUDED."accessType",
               reason = EXCLUDED.reason,
               notes = EXCLUDED.notes,
               "expiresAt" = EXCLUDED."expiresAt",
               "grantedById" = EXCLUDED."grantedById",
               "updatedAt" = now()
         WHERE teacher_student_access."isActive" = false
         RETURNING id`,
        [
          dto.teacherId,
          dto.studentId,
          dto.academicYearId,
          dto.accessType,
          dto.reason,
          dto.notes ?? null,
          dto.expiresAt ? new Date(dto.expiresAt) : null,
          grantedById,
        ],
      );
      return rows[0];
    });
    if (!result) {
      throw new ConflictException('Ya existe un acceso activo para este profesor, alumno y curso académico');
    }
    const full = await this.baseQuery().where('access.id = :id', { id: result.id }).getOne();
    return this.formatAccess(full!);
  }

  async update(id: string, dto: UpdateAccessDto): Promise<any> {
    const access = await this.repo.findOne({ where: { id } });
    if (!access) throw new NotFoundException('Acceso no encontrado');

    Object.assign(access, {
      ...dto,
      expiresAt: dto.expiresAt !== undefined
        ? (dto.expiresAt ? new Date(dto.expiresAt) : null)
        : access.expiresAt,
    });
    await this.repo.save(access);
    const full = await this.baseQuery().where('access.id = :id', { id }).getOne();
    return this.formatAccess(full!);
  }

  async deactivate(id: string): Promise<any> {
    return this.update(id, { isActive: false });
  }

  async delete(id: string): Promise<void> {
    const result = await this.repo.update({ id }, { isActive: false });
    if (!result.affected) throw new NotFoundException('Acceso no encontrado');
  }

  async findOne(id: string): Promise<any> {
    const access = await this.baseQuery().where('access.id = :id', { id }).getOne();
    if (!access) throw new NotFoundException('Acceso no encontrado');
    return this.formatAccess(access);
  }

  async findAll(query: QueryAccessDto): Promise<any[]> {
    const qb = this.baseQuery();

    if (query.teacherId) qb.andWhere('access.teacherId = :teacherId', { teacherId: query.teacherId });
    if (query.studentId) qb.andWhere('access.studentId = :studentId', { studentId: query.studentId });
    if (query.academicYearId) qb.andWhere('access.academicYearId = :academicYearId', { academicYearId: query.academicYearId });
    if (query.accessType) qb.andWhere('access.accessType = :accessType', { accessType: query.accessType });
    if (query.reason) qb.andWhere('access.reason = :reason', { reason: query.reason });
    if (query.isActive !== undefined) {
      const isActive = query.isActive === true || query.isActive === 'true';
      qb.andWhere('access.isActive = :isActive', { isActive });
    }

    const accesses = await qb.orderBy('access.createdAt', 'DESC').getMany();
    return accesses.map((a) => this.formatAccess(a));
  }

  async findByTeacher(teacherId: string, academicYearId?: string, activeOnly = true): Promise<any[]> {
    const query: QueryAccessDto = { teacherId };
    if (academicYearId) query.academicYearId = academicYearId;
    if (activeOnly) query.isActive = true;
    return this.findAll(query);
  }

  async findByStudent(studentId: string, academicYearId?: string, activeOnly = true): Promise<any[]> {
    const query: QueryAccessDto = { studentId };
    if (academicYearId) query.academicYearId = academicYearId;
    if (activeOnly) query.isActive = true;
    return this.findAll(query);
  }

  async copyToNewYear(fromAcademicYearId: string, toAcademicYearId: string): Promise<{ copiedCount: number; message: string }> {
    if (fromAcademicYearId === toAcademicYearId) {
      throw new ConflictException('El curso de origen y el de destino deben ser diferentes');
    }
    const copiedCount = await this.repo.manager.transaction(async (manager) => {
      const years = await manager.query(
        `SELECT id, "isArchived" FROM academic_years
         WHERE id = ANY($1::uuid[])
         FOR SHARE`,
        [[fromAcademicYearId, toAcademicYearId]],
      );
      if (!years.some((year) => year.id === fromAcademicYearId)) {
        throw new NotFoundException('El curso académico de origen no existe');
      }
      const target = years.find((year) => year.id === toAcademicYearId);
      if (!target || target.isArchived) {
        throw new ConflictException('El curso académico de destino no existe o está archivado');
      }

      const inserted: Array<{ id: string }> = await manager.query(
        `INSERT INTO teacher_student_access
           ("teacherId", "studentId", "academicYearId", "accessType", reason, notes,
            "isActive", "expiresAt", "grantedById", "createdAt", "updatedAt")
         SELECT source."teacherId", source."studentId", $2, source."accessType",
                source.reason, source.notes, true, NULL, source."grantedById", now(), now()
         FROM teacher_student_access source
         JOIN teachers t ON t.id = source."teacherId"
         JOIN users teacher_user ON teacher_user.id = t."userId" AND teacher_user."isActive" = true
         JOIN students st ON st.id = source."studentId"
         JOIN users student_user ON student_user.id = st."userId" AND student_user."isActive" = true
         WHERE source."academicYearId" = $1 AND source."isActive" = true
         ON CONFLICT ("teacherId", "studentId", "academicYearId") DO NOTHING
         RETURNING id`,
        [fromAcademicYearId, toAcademicYearId],
      );
      return inserted.length;
    });
    return { copiedCount, message: `Se copiaron ${copiedCount} accesos al nuevo año académico` };
  }

  async bulkAssign(
    dto: BulkAssignDto,
    grantedById: string,
  ): Promise<{ created: number; skipped: number; total: number }> {
    const { ids: _ids, ...result } = await this.repo.manager.transaction((manager) =>
      this.assignStudentIds(manager, dto, dto.studentIds, grantedById),
    );
    return result;
  }

  async bulkAssignToAll(
    dto: BulkAssignAllDto,
    grantedById: string,
  ): Promise<{ created: number; skipped: number; total: number }> {
    return this.repo.manager.transaction(async (manager) => {
      const students: Array<{ id: string }> = await manager.query(
        `SELECT st.id
         FROM students st
         JOIN users u ON u.id = st."userId"
         WHERE u."isActive" = true
         ORDER BY st.id
         FOR SHARE`,
      );
      const { ids: _ids, ...result } = await this.assignStudentIds(
        manager,
        dto,
        students.map((student) => student.id),
        grantedById,
      );
      return result;
    });
  }

  getAccessTypes() {
    return [
      { value: 'read', label: 'Solo lectura' },
      { value: 'write', label: 'Lectura y escritura' },
      { value: 'full', label: 'Acceso completo' },
    ];
  }

  getAccessReasons() {
    return [
      { value: 'tutor', label: 'Tutor' },
      { value: 'support', label: 'Apoyo educativo' },
      { value: 'coordinator', label: 'Coordinador' },
      { value: 'counselor', label: 'Orientador' },
      { value: 'substitute', label: 'Sustituto' },
      { value: 'special_needs', label: 'Necesidades especiales' },
      { value: 'admin_override', label: 'Asignación administrativa' },
      { value: 'other', label: 'Otro' },
    ];
  }
}
