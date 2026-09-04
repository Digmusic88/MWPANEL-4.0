import { describe, expect, it } from 'vitest';
import { buildScheduleRows } from '../scheduleRows';

const session = (
  id: string,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
  slotId = `${startTime}-${endTime}`
) => ({
  id,
  dayOfWeek,
  timeSlot: { id: slotId, startTime, endTime },
});

describe('buildScheduleRows', () => {
  it('respects Monday=1 and keeps Friday=5 visible', () => {
    const rows = buildScheduleRows([
      session('monday', 1, '09:00:00', '09:45:00', 'slot-1'),
      session('friday', 5, '09:00:00', '09:45:00', 'slot-1'),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].day1).toEqual([expect.objectContaining({ id: 'monday' })]);
    expect(rows[0].day5).toEqual([expect.objectContaining({ id: 'friday' })]);
    expect(rows[0].day4).toEqual([]);
  });

  it('uses real intervals and preserves simultaneous sessions', () => {
    const rows = buildScheduleRows([
      session('half-hour-a', 2, '10:30:00', '11:15:00', 'slot-half'),
      session('half-hour-b', 2, '10:30:00', '11:15:00', 'slot-half'),
      session('early', 3, '08:15:00', '09:00:00', 'slot-early'),
    ]);

    expect(rows.map(row => row.time)).toEqual(['08:15–09:00', '10:30–11:15']);
    expect(rows[1].day2).toHaveLength(2);
  });

  it('uses canonical session times before the legacy slot', () => {
    const legacy = session('custom', 1, '08:00:00', '09:00:00', 'slot-1');
    const rows = buildScheduleRows([
      { ...legacy, startTime: '08:05:00', endTime: '08:45:00' },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].time).toBe('08:05–08:45');
  });
});
