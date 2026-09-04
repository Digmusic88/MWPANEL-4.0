export const ROOM_SCHEDULE_SNAP_MINUTES = 5;
export const ROOM_SCHEDULE_MIN_DURATION_MINUTES = 15;
// The legacy room timetable used 38px rows for each 30-minute interval. Keep
// that familiar visual density while the underlying timeline remains fully
// proportional (including 40/45-minute lessons and real gaps).
export const ROOM_SCHEDULE_MINUTE_HEIGHT = 38 / 30;
export const ROOM_SCHEDULE_COLLAPSED_GAP_HEIGHT = 30;

export type ScheduleInterval = {
  start: string;
  end: string;
};

export type ScheduleColumnPosition = { weekday: number; room: string };

export function isSecretariaScheduleGroup(group: { serviceCode?: string | null }): boolean {
  return String(group.serviceCode || '').toUpperCase() !== 'ESCUELA';
}

/** Resizing only changes the interval end; it can never move the class column. */
export function resolveScheduleGestureColumn(
  kind: 'move' | 'resize',
  original: ScheduleColumnPosition,
  hovered: ScheduleColumnPosition,
): ScheduleColumnPosition {
  return kind === 'resize' ? original : hovered;
}

export type ScheduleRangeSegment = {
  type: 'range';
  start: number;
  end: number;
  top: number;
  height: number;
};

export type ScheduleGapSegment = {
  type: 'gap';
  start: number;
  end: number;
  top: number;
  height: number;
};

export type ScheduleTimelineSegment = ScheduleRangeSegment | ScheduleGapSegment;

export type ScheduleTimeline = {
  segments: ScheduleTimelineSegment[];
  height: number;
  firstMinute: number;
  lastMinute: number;
};

export type PositionedScheduleBlock<T> = {
  block: T;
  lane: number;
  lanes: number;
};

const MINUTES_PER_DAY = 24 * 60;

export function parseScheduleTime(value: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(value || '').trim());
  if (!match) return Number.NaN;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return Number.NaN;
  }
  return hours * 60 + minutes;
}

export function formatScheduleTime(value: number): string {
  const minute = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(value)));
  const hours = Math.floor(minute / 60);
  const minutes = minute % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function snapScheduleMinute(value: number, step = ROOM_SCHEDULE_SNAP_MINUTES): number {
  return Math.round(value / step) * step;
}

export function scheduleIntervalsOverlap(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number,
): boolean {
  return firstStart < secondEnd && secondStart < firstEnd;
}

export function validateScheduleInterval(start: string, end: string): string | null {
  const startMinute = parseScheduleTime(start);
  const endMinute = parseScheduleTime(end);
  if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute)) return 'Introduce horas válidas.';
  if (endMinute <= startMinute) return 'La hora de fin debe ser posterior a la de inicio.';
  if (endMinute - startMinute < ROOM_SCHEDULE_MIN_DURATION_MINUTES) {
    return `La duración mínima es de ${ROOM_SCHEDULE_MIN_DURATION_MINUTES} minutos.`;
  }
  if (endMinute - startMinute > 12 * 60) return 'La duración máxima es de 12 horas.';
  return null;
}

type TimelineOptions = {
  emptyStart?: number;
  emptyEnd?: number;
  padding?: number;
  collapseAfter?: number;
  minuteHeight?: number;
  collapsedGapHeight?: number;
};

/** Builds a proportional timeline; real pauses remain proportional by default. */
export function buildScheduleTimeline(
  intervals: ScheduleInterval[],
  options: TimelineOptions = {},
): ScheduleTimeline {
  const emptyStart = options.emptyStart ?? 16 * 60;
  const emptyEnd = options.emptyEnd ?? 20 * 60;
  const padding = options.padding ?? 30;
  // Real pauses stay proportional by default. A consumer may opt into an
  // explicit collapsed-gap marker, but the room schedule deliberately does not.
  const collapseAfter = options.collapseAfter ?? Number.POSITIVE_INFINITY;
  const minuteHeight = options.minuteHeight ?? ROOM_SCHEDULE_MINUTE_HEIGHT;
  const collapsedGapHeight = options.collapsedGapHeight ?? ROOM_SCHEDULE_COLLAPSED_GAP_HEIGHT;

  const windows = intervals.flatMap((interval) => {
    const start = parseScheduleTime(interval.start);
    const end = parseScheduleTime(interval.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
    return [{
      start: Math.max(0, Math.floor(start / 30) * 30 - padding),
      end: Math.min(MINUTES_PER_DAY, Math.ceil(end / 30) * 30 + padding),
    }];
  }).sort((first, second) => first.start - second.start || first.end - second.end);

  if (windows.length === 0) windows.push({ start: emptyStart, end: emptyEnd });

  const merged: Array<{ start: number; end: number }> = [];
  for (const window of windows) {
    const previous = merged[merged.length - 1];
    if (!previous || window.start - previous.end > collapseAfter) {
      merged.push({ ...window });
    } else {
      previous.end = Math.max(previous.end, window.end);
    }
  }

  const segments: ScheduleTimelineSegment[] = [];
  let top = 0;
  merged.forEach((window, index) => {
    if (index > 0) {
      const previous = merged[index - 1];
      segments.push({
        type: 'gap',
        start: previous.end,
        end: window.start,
        top,
        height: collapsedGapHeight,
      });
      top += collapsedGapHeight;
    }
    const height = Math.max(1, (window.end - window.start) * minuteHeight);
    segments.push({ type: 'range', start: window.start, end: window.end, top, height });
    top += height;
  });

  return {
    segments,
    height: top,
    firstMinute: merged[0].start,
    lastMinute: merged[merged.length - 1].end,
  };
}

export function scheduleMinuteToY(timeline: ScheduleTimeline, minute: number): number {
  const first = timeline.segments[0];
  const last = timeline.segments[timeline.segments.length - 1];
  if (minute <= first.start) return first.top;
  if (minute >= last.end) return last.top + last.height;

  for (const segment of timeline.segments) {
    if (minute < segment.start || minute > segment.end) continue;
    if (segment.type === 'gap') {
      return segment.top + (minute - segment.start) / (segment.end - segment.start) * segment.height;
    }
    return segment.top + (minute - segment.start) / (segment.end - segment.start) * segment.height;
  }
  return 0;
}

export function scheduleYToMinute(
  timeline: ScheduleTimeline,
  y: number,
): { minute: number; inCollapsedGap: boolean } {
  const clampedY = Math.max(0, Math.min(timeline.height, y));
  for (const segment of timeline.segments) {
    if (clampedY < segment.top || clampedY > segment.top + segment.height) continue;
    if (segment.type === 'gap') {
      const minute = clampedY < segment.top + segment.height / 2 ? segment.start : segment.end;
      return { minute: snapScheduleMinute(minute), inCollapsedGap: true };
    }
    const ratio = segment.height === 0 ? 0 : (clampedY - segment.top) / segment.height;
    return {
      minute: snapScheduleMinute(segment.start + ratio * (segment.end - segment.start)),
      inCollapsedGap: false,
    };
  }
  return {
    minute: clampedY <= 0 ? timeline.firstMinute : timeline.lastMinute,
    inCollapsedGap: false,
  };
}

export function scheduleTimelineTicks(timeline: ScheduleTimeline): Array<{ minute: number; top: number }> {
  return timeline.segments.flatMap((segment) => {
    if (segment.type !== 'range') return [];
    const ticks: Array<{ minute: number; top: number }> = [];
    for (let minute = Math.ceil(segment.start / 30) * 30; minute <= segment.end; minute += 30) {
      ticks.push({ minute, top: scheduleMinuteToY(timeline, minute) });
    }
    return ticks;
  });
}

export function moveScheduleInterval(
  start: number,
  end: number,
  requestedStart: number,
): { start: number; end: number } {
  const duration = end - start;
  const nextStart = Math.max(0, Math.min(MINUTES_PER_DAY - duration, snapScheduleMinute(requestedStart)));
  return { start: nextStart, end: nextStart + duration };
}

export function resizeScheduleInterval(
  start: number,
  requestedEnd: number,
): { start: number; end: number } {
  const end = Math.max(
    start + ROOM_SCHEDULE_MIN_DURATION_MINUTES,
    Math.min(MINUTES_PER_DAY, snapScheduleMinute(requestedEnd)),
  );
  return { start, end };
}

/** Assigns side-by-side lanes only to blocks whose real intervals overlap. */
export function positionScheduleBlocks<T extends ScheduleInterval>(blocks: T[]): PositionedScheduleBlock<T>[] {
  const sorted = [...blocks].sort((first, second) => {
    const startDelta = parseScheduleTime(first.start) - parseScheduleTime(second.start);
    return startDelta || parseScheduleTime(first.end) - parseScheduleTime(second.end);
  });
  const result: PositionedScheduleBlock<T>[] = [];
  let cluster: Array<{ block: T; lane: number }> = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const flush = () => {
    const lanes = Math.max(1, laneEnds.length);
    cluster.forEach((placed) => result.push({ ...placed, lanes }));
    cluster = [];
    laneEnds = [];
    clusterEnd = -1;
  };

  for (const block of sorted) {
    const start = parseScheduleTime(block.start);
    const end = parseScheduleTime(block.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    if (cluster.length && start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    cluster.push({ block, lane });
    clusterEnd = Math.max(clusterEnd, end);
  }
  if (cluster.length) flush();
  return result;
}
