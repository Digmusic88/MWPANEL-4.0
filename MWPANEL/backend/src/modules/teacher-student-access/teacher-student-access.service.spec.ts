import { ConflictException, NotFoundException } from '@nestjs/common';
import { TeacherStudentAccessService } from './teacher-student-access.service';

describe('TeacherStudentAccessService atomic writers', () => {
  let query: jest.Mock;
  let manager: any;
  let repo: any;
  let service: TeacherStudentAccessService;

  beforeEach(() => {
    query = jest.fn(async (sql: string, params?: unknown[]) => {
      if (sql.includes('FROM teachers t')) return [{ id: 'teacher-1' }];
      if (sql.includes('FROM academic_years') && sql.includes('ANY')) {
        return [
          { id: 'year-source', isArchived: false },
          { id: 'year-1', isArchived: false },
        ];
      }
      if (sql.includes('FROM academic_years')) return [{ id: 'year-1' }];
      if (sql.includes('WHERE st.id = ANY')) {
        return ((params?.[0] as string[]) || []).map((id) => ({ id }));
      }
      if (sql.includes('FROM students st') && sql.includes('ORDER BY st.id')) {
        return [{ id: 'student-1' }, { id: 'student-2' }];
      }
      if (sql.includes('INSERT INTO teacher_student_access') && sql.includes('unnest')) {
        return [{ id: 'access-1' }];
      }
      if (sql.includes('INSERT INTO teacher_student_access') && sql.includes('FROM teacher_student_access source')) {
        return [{ id: 'copied-1' }, { id: 'copied-2' }];
      }
      return [];
    });
    manager = { query };
    repo = {
      manager: {
        transaction: jest.fn(async (callback: (executor: any) => unknown) => callback(manager)),
      },
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      remove: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    service = new TeacherStudentAccessService(repo);
  });

  it('realiza el bulk en una transacción y un único INSERT set-based idempotente', async () => {
    await expect(service.bulkAssign({
      teacherId: 'teacher-1',
      academicYearId: 'year-1',
      studentIds: ['student-1', 'student-2'],
      accessType: 'write',
      reason: 'support',
    }, 'admin-1')).resolves.toEqual({ created: 1, skipped: 1, total: 2 });

    expect(repo.manager.transaction).toHaveBeenCalledTimes(1);
    const insertSql = query.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('INSERT INTO teacher_student_access'));
    expect(insertSql).toContain('FROM unnest($2::uuid[])');
    expect(insertSql).toContain('ON CONFLICT ("teacherId", "studentId", "academicYearId") DO UPDATE');
    expect(insertSql).toContain('WHERE teacher_student_access."isActive" = false');
    expect(query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO teacher_student_access'))).toHaveLength(1);
  });

  it('rechaza de forma atómica si algún alumno no existe o está inactivo', async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM teachers t')) return [{ id: 'teacher-1' }];
      if (sql.includes('FROM academic_years')) return [{ id: 'year-1' }];
      if (sql.includes('WHERE st.id = ANY')) return [{ id: 'student-1' }];
      return [];
    });

    await expect(service.bulkAssign({
      teacherId: 'teacher-1',
      academicYearId: 'year-1',
      studentIds: ['student-1', 'student-inactive'],
    }, 'admin-1')).rejects.toBeInstanceOf(NotFoundException);

    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO teacher_student_access'))).toBe(false);
  });

  it('valida profesor activo y curso no archivado antes de escribir', async () => {
    query.mockResolvedValueOnce([]);
    await expect(service.bulkAssign({
      teacherId: 'teacher-inactive',
      academicYearId: 'year-1',
      studentIds: ['student-1'],
    }, 'admin-1')).rejects.toThrow(/profesor/i);

    query.mockReset();
    query
      .mockResolvedValueOnce([{ id: 'teacher-1' }])
      .mockResolvedValueOnce([]);
    await expect(service.bulkAssign({
      teacherId: 'teacher-1',
      academicYearId: 'year-archived',
      studentIds: ['student-1'],
    }, 'admin-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('bulk-assign-all selecciona únicamente alumnos activos dentro de la misma transacción', async () => {
    await expect(service.bulkAssignToAll({
      teacherId: 'teacher-1',
      academicYearId: 'year-1',
    }, 'admin-1')).resolves.toEqual({ created: 1, skipped: 1, total: 2 });

    const poolSql = query.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('ORDER BY st.id'));
    expect(poolSql).toContain('u."isActive" = true');
    expect(repo.manager.transaction).toHaveBeenCalledTimes(1);
  });

  it('DELETE lógico desactiva y nunca elimina físicamente el histórico', async () => {
    await expect(service.delete('access-1')).resolves.toBeUndefined();

    expect(repo.update).toHaveBeenCalledWith({ id: 'access-1' }, { isActive: false });
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it('copia el curso mediante INSERT set-based y omite duplicados de forma segura', async () => {
    await expect(service.copyToNewYear('year-source', 'year-1')).resolves.toEqual({
      copiedCount: 2,
      message: 'Se copiaron 2 accesos al nuevo año académico',
    });

    const insertSql = query.mock.calls.map(([sql]) => sql)
      .find((sql) => sql.includes('FROM teacher_student_access source'));
    expect(insertSql).toContain('teacher_user."isActive" = true');
    expect(insertSql).toContain('student_user."isActive" = true');
    expect(insertSql).toContain('ON CONFLICT ("teacherId", "studentId", "academicYearId") DO NOTHING');
  });
});
