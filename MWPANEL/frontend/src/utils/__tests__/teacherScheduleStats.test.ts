import { describe, expect, it } from 'vitest';
import { teacherScheduleStats } from '../teacherScheduleStats';

describe('teacherScheduleStats', () => {
  it('integra mañana y tarde en todas las estadísticas sin duplicar sesiones', () => {
    const morning = [
      {
        id: 'morning-1',
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '09:50',
        subjectAssignment: { subject: { id: 'maths' } },
      },
      {
        id: 'morning-2',
        dayOfWeek: 2,
        timeSlot: { startTime: '10:00', endTime: '11:00' },
        subjectAssignment: { subject: { id: 'maths' } },
      },
    ];
    const afternoon = [
      { id: 'afternoon-1', groupId: 'english-a', weekday: 2, startTime: '16:30', endTime: '17:15' },
      { id: 'afternoon-2', groupId: 'english-a', weekday: 4, startTime: '16:30', endTime: '17:30' },
      { id: 'afternoon-2', groupId: 'english-a', weekday: 4, startTime: '16:30', endTime: '17:30' },
    ];

    expect(teacherScheduleStats(morning, afternoon)).toEqual({
      sessionCount: 4,
      morningSessionCount: 2,
      afternoonSessionCount: 2,
      teachingUnitCount: 2,
      morningSubjectCount: 1,
      afternoonGroupCount: 1,
      teachingDays: 3,
      morningMinutes: 110,
      afternoonMinutes: 105,
      totalMinutes: 215,
    });
  });
});
