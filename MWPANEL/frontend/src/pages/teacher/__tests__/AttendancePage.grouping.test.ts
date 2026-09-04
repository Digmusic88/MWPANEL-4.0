import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_GROUP_LABELS,
  splitAttendanceGroups,
} from '../AttendancePage';

describe('AttendancePage teacher group responsibilities', () => {
  it('separa el grupo cuya primera sesión imparte el profesor de los grupos de consulta', () => {
    const result = splitAttendanceGroups([
      {
        id: 'group-3',
        name: 'Grupo 3',
        attendanceAccess: 'read',
        canEditAttendance: false,
      },
      {
        id: 'group-4',
        name: 'Grupo 4',
        attendanceAccess: 'edit',
        canEditAttendance: true,
      },
      {
        id: 'group-5',
        name: 'Grupo 5',
        attendanceAccess: 'read',
        canEditAttendance: false,
      },
    ]);

    expect(result.responsibleGroups.map(group => group.id)).toEqual([
      'group-4',
    ]);
    expect(result.otherGroups.map(group => group.id)).toEqual([
      'group-3',
      'group-5',
    ]);
    expect(ATTENDANCE_GROUP_LABELS).toEqual({
      responsible: 'Grupos en los que pasas lista este día',
      other: 'Otros grupos y tutorías',
    });
  });

  it('trata como solo consulta cualquier respuesta antigua sin permiso explícito', () => {
    const result = splitAttendanceGroups([
      { id: 'legacy-group', name: 'Grupo heredado' },
    ]);

    expect(result.responsibleGroups).toEqual([]);
    expect(result.otherGroups).toHaveLength(1);
  });
});
