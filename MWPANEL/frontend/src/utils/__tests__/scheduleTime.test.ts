import { describe, expect, it } from 'vitest';
import {
  isScheduleIntervalCoveredByWindows,
  scheduleDisplayTime,
  scheduleMinutesToTime,
  scheduleSessionInterval,
  scheduleSessionStart,
  scheduleTimeToMinutes,
} from '../scheduleTime';

describe('scheduleTime', () => {
  it('normaliza HH:mm y HH:mm:ss sin perder minutos no redondos', () => {
    expect(scheduleTimeToMinutes('08:05')).toBe(485);
    expect(scheduleTimeToMinutes('08:45:00')).toBe(525);
    expect(scheduleMinutesToTime(525)).toBe('08:45');
    expect(scheduleDisplayTime('08:45:00')).toBe('08:45');
  });

  it('prioriza el intervalo canónico sobre la franja legacy', () => {
    const session = {
      startTime: '08:05:00',
      endTime: '08:45:00',
      timeSlot: { startTime: '08:00:00', endTime: '09:00:00' },
    };
    expect(scheduleSessionStart(session)).toBe('08:05:00');
    expect(scheduleSessionInterval(session)).toEqual({ start: 485, end: 525 });
  });

  it('mantiene compatibilidad de lectura con una franja antigua', () => {
    expect(
      scheduleSessionInterval({
        timeSlot: { startTime: '09:00:00', endTime: '10:00:00' },
      })
    ).toEqual({ start: 540, end: 600 });
  });

  it('exige que la unión continua de ventanas cubra todo el intervalo', () => {
    const adjacent = [
      { startTime: '08:00', endTime: '08:30' },
      { startTime: '08:30', endTime: '09:00' },
    ];
    expect(isScheduleIntervalCoveredByWindows(485, 525, adjacent)).toBe(true);
    expect(
      isScheduleIntervalCoveredByWindows(485, 525, [
        { startTime: '08:00', endTime: '08:30' },
        { startTime: '08:35', endTime: '09:00' },
      ])
    ).toBe(false);
  });
});
