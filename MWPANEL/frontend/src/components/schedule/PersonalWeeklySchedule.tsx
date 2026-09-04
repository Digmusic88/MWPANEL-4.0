import React, { useMemo } from 'react';
import { ClockCircleOutlined, EnvironmentOutlined } from '@ant-design/icons';
import { useResponsive } from '@/hooks/useResponsive';
import {
  scheduleDisplayTime,
  scheduleSessionEnd,
  scheduleSessionStart,
  scheduleTimeToMinutes,
} from '@/utils/scheduleTime';
import { getSubjectColor } from '@/utils/subjectColors';
import './personal-weekly-schedule.css';

export interface PersonalScheduleSession {
  id: string;
  dayOfWeek: number;
  startTime?: string | null;
  endTime?: string | null;
  timeSlot?: {
    startTime?: string | null;
    endTime?: string | null;
  } | null;
  classroom?: { name?: string | null } | null;
  subjectAssignment: {
    subject: {
      id: string;
      name: string;
      code?: string | null;
      color?: string | null;
    };
  };
}

interface PersonalWeeklyScheduleProps<T extends PersonalScheduleSession> {
  sessions: T[];
  getLabel: (session: T) => string;
  onSelect: (session: T) => void;
  emptyLabel?: string;
}

interface PositionedSession<T> {
  session: T;
  start: number;
  end: number;
  lane: number;
  laneCount: number;
}

const DAYS = [
  { value: 1, long: 'Lunes', short: 'Lun' },
  { value: 2, long: 'Martes', short: 'Mar' },
  { value: 3, long: 'Miércoles', short: 'Mié' },
  { value: 4, long: 'Jueves', short: 'Jue' },
  { value: 5, long: 'Viernes', short: 'Vie' },
];

const PIXELS_PER_MINUTE = 1.55;

const readableTime = (value?: string | null) =>
  scheduleDisplayTime(value || '') || '--:--';

function positionDay<T extends PersonalScheduleSession>(
  sessions: T[]
): PositionedSession<T>[] {
  const sorted = sessions
    .map(session => ({
      session,
      start: scheduleTimeToMinutes(scheduleSessionStart(session)),
      end: scheduleTimeToMinutes(scheduleSessionEnd(session)),
    }))
    .filter(
      (item): item is { session: T; start: number; end: number } =>
        item.start !== null && item.end !== null && item.end > item.start
    )
    .sort((left, right) => left.start - right.start || left.end - right.end);

  const laneEnds: number[] = [];
  const positioned = sorted.map(item => {
    let lane = laneEnds.findIndex(end => end <= item.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.end;
    return { ...item, lane, laneCount: 1 };
  });
  const laneCount = Math.max(1, laneEnds.length);
  return positioned.map(item => ({ ...item, laneCount }));
}

export function PersonalWeeklySchedule<T extends PersonalScheduleSession>({
  sessions,
  getLabel,
  onSelect,
  emptyLabel = 'Sin clases',
}: PersonalWeeklyScheduleProps<T>) {
  const { isMobile } = useResponsive();

  const validSessions = useMemo(
    () =>
      sessions.filter(session => {
        const start = scheduleTimeToMinutes(scheduleSessionStart(session));
        const end = scheduleTimeToMinutes(scheduleSessionEnd(session));
        return (
          Number(session.dayOfWeek) >= 1 &&
          Number(session.dayOfWeek) <= 5 &&
          start !== null &&
          end !== null &&
          end > start
        );
      }),
    [sessions]
  );

  const positionedByDay = useMemo(() => {
    return DAYS.reduce(
      (result, day) => {
        result[day.value] = positionDay(
          validSessions.filter(
            session => Number(session.dayOfWeek) === day.value
          )
        );
        return result;
      },
      {} as Record<number, PositionedSession<T>[]>
    );
  }, [validSessions]);

  const range = useMemo(() => {
    const starts = validSessions
      .map(session => scheduleTimeToMinutes(scheduleSessionStart(session)))
      .filter((value): value is number => value !== null);
    const ends = validSessions
      .map(session => scheduleTimeToMinutes(scheduleSessionEnd(session)))
      .filter((value): value is number => value !== null);
    const first = starts.length ? Math.min(...starts) : 8 * 60;
    const last = ends.length ? Math.max(...ends) : 15 * 60;
    const start = Math.max(0, Math.floor((first - 30) / 30) * 30);
    const roundedEnd = Math.min(24 * 60, Math.ceil((last + 30) / 30) * 30);
    return { start, end: Math.max(roundedEnd, start + 120) };
  }, [validSessions]);

  const timeMarks = useMemo(() => {
    const marks: number[] = [];
    for (let minute = range.start; minute <= range.end; minute += 30) {
      marks.push(minute);
    }
    return marks;
  }, [range]);

  const subjects = useMemo(() => {
    const unique = new Map<string, T['subjectAssignment']['subject']>();
    validSessions.forEach(session => {
      const subject = session.subjectAssignment.subject;
      if (subject?.id) unique.set(subject.id, subject);
    });
    return [...unique.values()].sort((left, right) =>
      left.name.localeCompare(right.name, 'es')
    );
  }, [validSessions]);

  if (!validSessions.length) {
    return (
      <div
        role='status'
        style={{
          padding: '40px 20px',
          border: '1px dashed var(--mw-border, #d8dfdc)',
          borderRadius: 14,
          textAlign: 'center',
          color: 'var(--mw-text-secondary, #66736e)',
          background: 'var(--mw-surface-soft, #f7faf8)',
        }}
      >
        {emptyLabel}
      </div>
    );
  }

  const renderSessionContent = (
    session: T,
    compact = false,
    showClassroom = true
  ) => {
    const subject = session.subjectAssignment.subject;
    const start = readableTime(scheduleSessionStart(session));
    const end = readableTime(scheduleSessionEnd(session));
    return (
      <>
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontSize: compact ? 11 : 12,
            fontWeight: 700,
            opacity: 0.78,
          }}
        >
          <ClockCircleOutlined aria-hidden /> {start}–{end}
        </span>
        <span
          style={{
            display: '-webkit-box',
            WebkitLineClamp: compact ? 2 : 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            marginTop: 4,
            fontSize: compact ? 12 : 13,
            lineHeight: 1.25,
            fontWeight: 800,
          }}
        >
          {getLabel(session)}
        </span>
        {showClassroom && session.classroom?.name && (
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              marginTop: 5,
              fontSize: 11,
              opacity: 0.78,
            }}
          >
            <EnvironmentOutlined aria-hidden /> {session.classroom.name}
          </span>
        )}
      </>
    );
  };

  if (isMobile) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {DAYS.map(day => {
          const daySessions = positionedByDay[day.value] || [];
          return (
            <section
              key={day.value}
              aria-labelledby={`personal-schedule-day-${day.value}`}
              style={{
                border: '1px solid var(--mw-border, #d8dfdc)',
                borderRadius: 14,
                overflow: 'hidden',
                background: '#fff',
              }}
            >
              <div
                id={`personal-schedule-day-${day.value}`}
                style={{
                  padding: '10px 14px',
                  background: 'var(--mw-surface-soft, #f3f7f4)',
                  borderBottom: daySessions.length
                    ? '1px solid var(--mw-border, #d8dfdc)'
                    : undefined,
                  fontWeight: 800,
                }}
              >
                {day.long}
                <span
                  style={{
                    marginLeft: 8,
                    color: 'var(--mw-text-secondary, #66736e)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  {daySessions.length
                    ? `${daySessions.length} ${daySessions.length === 1 ? 'clase' : 'clases'}`
                    : 'Sin clases'}
                </span>
              </div>
              {daySessions.length > 0 && (
                <div style={{ display: 'grid', gap: 8, padding: 10 }}>
                  {daySessions.map(({ session }) => {
                    const subject = session.subjectAssignment.subject;
                    const colors = getSubjectColor(subject.name, subject.color);
                    return (
                      <button
                        key={session.id}
                        type='button'
                        className='mw-personal-schedule-session'
                        onClick={() => onSelect(session)}
                        aria-label={`Abrir ${getLabel(session)}, ${day.long}, ${readableTime(scheduleSessionStart(session))}${session.classroom?.name ? `, ${session.classroom.name}` : ''}`}
                        style={{
                          width: '100%',
                          padding: '10px 12px',
                          border: `1px solid ${colors.border}`,
                          borderLeft: `6px solid ${colors.border}`,
                          borderRadius: 10,
                          background: colors.background,
                          color: colors.text,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        {renderSessionContent(session, true)}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  const bodyHeight = (range.end - range.start) * PIXELS_PER_MINUTE;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px 16px',
          marginBottom: 14,
          padding: '10px 12px',
          borderRadius: 12,
          background: 'var(--mw-surface-soft, #f5f8f6)',
        }}
        aria-label='Leyenda de asignaturas'
      >
        {subjects.map(subject => {
          const colors = getSubjectColor(subject.name, subject.color);
          return (
            <span
              key={subject.id}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}
            >
              <span
                aria-hidden
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 4,
                  background: colors.border,
                }}
              />
              <span style={{ fontSize: 12, fontWeight: 700 }}>
                {subject.name}
              </span>
            </span>
          );
        })}
      </div>

      <div
        style={{
          overflowX: 'auto',
          border: '1px solid var(--mw-border, #d8dfdc)',
          borderRadius: 14,
          background: '#fff',
        }}
      >
        <div
          style={{ minWidth: 900 }}
          role='table'
          aria-label='Horario semanal'
        >
          <div
            role='row'
            style={{
              display: 'grid',
              gridTemplateColumns: '76px repeat(5, minmax(150px, 1fr))',
              position: 'sticky',
              top: 0,
              zIndex: 5,
              borderBottom: '1px solid var(--mw-border, #d8dfdc)',
              background: '#fff',
            }}
          >
            <div
              role='columnheader'
              style={{
                padding: '13px 8px',
                color: 'var(--mw-text-secondary, #66736e)',
                fontSize: 12,
                fontWeight: 800,
                textAlign: 'center',
              }}
            >
              Hora
            </div>
            {DAYS.map(day => (
              <div
                role='columnheader'
                key={day.value}
                style={{
                  padding: '13px 10px',
                  borderLeft: '1px solid var(--mw-border, #d8dfdc)',
                  color: 'var(--mw-text, #25332d)',
                  fontWeight: 800,
                  textAlign: 'center',
                }}
              >
                {day.long}
              </div>
            ))}
          </div>

          <div
            role='row'
            style={{
              display: 'grid',
              gridTemplateColumns: '76px repeat(5, minmax(150px, 1fr))',
              height: bodyHeight,
            }}
          >
            <div style={{ position: 'relative', background: '#fbfcfb' }}>
              {timeMarks.map((minute, index) => (
                <span
                  key={minute}
                  style={{
                    position: 'absolute',
                    top:
                      index === 0
                        ? 5
                        : index === timeMarks.length - 1
                          ? bodyHeight - 5
                          : (minute - range.start) * PIXELS_PER_MINUTE,
                    right: 10,
                    transform:
                      index === 0
                        ? 'none'
                        : index === timeMarks.length - 1
                          ? 'translateY(-100%)'
                          : 'translateY(-50%)',
                    color: 'var(--mw-text-secondary, #66736e)',
                    fontSize: 11,
                    fontWeight: minute % 60 === 0 ? 800 : 500,
                  }}
                >
                  {`${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`}
                </span>
              ))}
            </div>

            {DAYS.map(day => (
              <div
                key={day.value}
                role='cell'
                style={{
                  position: 'relative',
                  borderLeft: '1px solid var(--mw-border, #d8dfdc)',
                  backgroundImage: `repeating-linear-gradient(to bottom, rgba(70, 92, 82, 0.12) 0, rgba(70, 92, 82, 0.12) 1px, transparent 1px, transparent ${30 * PIXELS_PER_MINUTE}px)`,
                }}
              >
                {(positionedByDay[day.value] || []).map(
                  ({ session, start, end, lane, laneCount }) => {
                    const subject = session.subjectAssignment.subject;
                    const colors = getSubjectColor(subject.name, subject.color);
                    const laneWidth = 100 / laneCount;
                    return (
                      <button
                        key={session.id}
                        type='button'
                        className='mw-personal-schedule-session'
                        onClick={() => onSelect(session)}
                        aria-label={`Abrir ${getLabel(session)}, ${day.long}, ${readableTime(scheduleSessionStart(session))}${session.classroom?.name ? `, ${session.classroom.name}` : ''}`}
                        style={{
                          position: 'absolute',
                          top: (start - range.start) * PIXELS_PER_MINUTE + 3,
                          left: `calc(${lane * laneWidth}% + 5px)`,
                          width: `calc(${laneWidth}% - 10px)`,
                          height: Math.max(
                            40,
                            (end - start) * PIXELS_PER_MINUTE - 6
                          ),
                          overflow: 'hidden',
                          padding: '6px 7px',
                          border: `1px solid ${colors.border}`,
                          borderLeft: `5px solid ${colors.border}`,
                          borderRadius: 9,
                          background: colors.background,
                          color: colors.text,
                          boxShadow: '0 2px 7px rgba(25, 48, 38, 0.10)',
                          textAlign: 'left',
                          cursor: 'pointer',
                          transition:
                            'transform 140ms ease, box-shadow 140ms ease',
                        }}
                      >
                        {renderSessionContent(session, true, end - start >= 70)}
                      </button>
                    );
                  }
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p
        style={{
          margin: '10px 2px 0',
          color: 'var(--mw-text-secondary, #66736e)',
          fontSize: 12,
        }}
      >
        Selecciona una clase para abrir sus detalles y accesos relacionados.
      </p>
    </div>
  );
}

export default PersonalWeeklySchedule;
