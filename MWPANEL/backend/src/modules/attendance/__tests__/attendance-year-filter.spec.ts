import { Between } from 'typeorm';
import { AttendanceService } from '../attendance.service';
import { AttendanceStatus } from '../entities/attendance-record.entity';

/**
 * Estos métodos solo usan attendanceRecordRepository (+ studentRepository,
 * familyRepository, familyStudentRepository para el guard de acceso, que NO se
 * dispara con rol admin/teacher). Instanciamos el servicio directamente con
 * stubs mínimos y dejamos el resto undefined: los métodos bajo prueba no los tocan.
 */
function makeService(findMock: jest.Mock): AttendanceService {
  const svc = Object.create(AttendanceService.prototype) as any;
  svc.attendanceRecordRepository = { find: findMock };
  svc.academicYearRepository = {
    findOne: jest.fn(async ({ where }: any) => ({
      id: where.id || 'year-current',
      name: where.id ? 'Histórico' : '2026-2027',
      startDate: new Date('2026-07-01T00:00:00.000Z'),
      endDate: new Date('2027-06-30T00:00:00.000Z'),
      isCurrent: !where.id,
      isArchived: false,
    })),
  };
  svc.studentRepository = { findOne: jest.fn() };
  svc.familyRepository = { findOne: jest.fn() };
  svc.familyStudentRepository = { findOne: jest.fn() };
  return svc as AttendanceService;
}

describe('AttendanceService year filter', () => {
  describe('getAttendanceByStudent', () => {
    it('con academicYearId añade el filtro al where', async () => {
      const find = jest.fn().mockResolvedValue([]);
      const svc = makeService(find);
      await svc.getAttendanceByStudent(
        's1',
        undefined,
        undefined,
        'u1',
        'admin',
        'year-X'
      );
      const where = find.mock.calls[0][0].where;
      expect(where.studentId).toBe('s1');
      expect(where.academicYearId).toBe('year-X');
    });

    it('sin academicYearId usa el curso activo y mantiene el filtro de rango', async () => {
      const find = jest.fn().mockResolvedValue([]);
      const svc = makeService(find);
      await svc.getAttendanceByStudent(
        's1',
        '2025-09-01',
        '2026-06-30',
        'u1',
        'admin'
      );
      const where = find.mock.calls[0][0].where;
      expect(where.studentId).toBe('s1');
      expect(where.date).toBeDefined(); // Between(...) presente
      expect(where.academicYearId).toBe('year-current');
    });

    it('con academicYearId Y fechas, ambos filtros coexisten', async () => {
      const find = jest.fn().mockResolvedValue([]);
      const svc = makeService(find);
      await svc.getAttendanceByStudent(
        's1',
        '2025-09-01',
        '2026-06-30',
        'u1',
        'admin',
        'year-X'
      );
      const where = find.mock.calls[0][0].where;
      expect(where.date).toBeDefined();
      expect(where.academicYearId).toBe('year-X');
    });
  });

  describe('getStudentAttendanceStats', () => {
    it('con academicYearId filtra por el año COMPLETO (sin ventana de days)', async () => {
      const find = jest
        .fn()
        .mockResolvedValue([
          {
            status: AttendanceStatus.PRESENT,
            date: new Date(),
            justification: null,
            markedById: 'm',
          },
        ]);
      const svc = makeService(find);
      const res = await svc.getStudentAttendanceStats(
        's1',
        30,
        'u1',
        'admin',
        'year-X'
      );
      const where = find.mock.calls[0][0].where;
      expect(where.studentId).toBe('s1');
      expect(where.academicYearId).toBe('year-X');
      // Con año concreto NO se aplica la ventana de últimos `days` días
      // (si no, un año pasado siempre daría 0 al no haber nada en los últimos 30 días)
      expect(where.date).toBeUndefined();
      expect(res.stats.presentDays).toBe(1);
    });

    it('sin academicYearId mantiene la ventana de días dentro del curso activo', async () => {
      const find = jest.fn().mockResolvedValue([]);
      const svc = makeService(find);
      await svc.getStudentAttendanceStats('s1', 30, 'u1', 'admin');
      const where = find.mock.calls[0][0].where;
      expect(where.date).toBeDefined();
      expect(where.academicYearId).toBe('year-current');
    });

    it('impide al profesor forzar un curso histórico aunque todavía imparta al alumno', async () => {
      const find = jest.fn().mockResolvedValue([]);
      const svc = makeService(find);

      await expect(
        svc.getStudentAttendanceStats(
          's1',
          30,
          'teacher-user',
          'teacher',
          'year-old'
        )
      ).rejects.toThrow(/curso activo/i);
      expect(find).not.toHaveBeenCalled();
    });
  });
});
