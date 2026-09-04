import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Dropdown,
  Empty,
  Select,
  Space,
  Tag,
  Typography,
} from 'antd';
import {
  ClockCircleOutlined,
  DragOutlined,
  MoreOutlined,
  PlusOutlined,
  StopOutlined,
  UserSwitchOutlined,
  VerticalAlignBottomOutlined,
} from '@ant-design/icons';
import {
  closestCorners,
  DndContext,
  DragEndEvent,
  getFirstCollision,
  KeyboardCode,
  KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  AcademicSession,
  TeachingGroupListItem,
} from '@/services/academicOrganizationService';
import {
  scheduleMinutesToTime,
  scheduleSessionInterval,
  scheduleTimeToMinutes,
} from '@/utils/scheduleTime';
import { teachingGroupOptionLabel } from '@/pages/shared/academicOrganizationPresentation';
import { getSubjectColor } from '@/utils/subjectColors';
import './AcademicScheduleBoard.css';

const { Text } = Typography;

const DAYS = [
  { value: 1, label: 'Lunes', short: 'Lun' },
  { value: 2, label: 'Martes', short: 'Mar' },
  { value: 3, label: 'Miércoles', short: 'Mié' },
  { value: 4, label: 'Jueves', short: 'Jue' },
  { value: 5, label: 'Viernes', short: 'Vie' },
];

const BLOCK_COLORS = [
  '#2C5F8A',
  '#579172',
  '#8A5A9B',
  '#B06B37',
  '#397A87',
  '#8A6D2F',
];
const GUIDE_MINUTES = 30;
const INTERACTION_SNAP_MINUTES = 5;
const DEFAULT_DURATION_MINUTES = 60;
const MIN_DURATION_MINUTES = 15;
const MAX_DURATION_MINUTES = 12 * 60;
const PIXELS_PER_MINUTE = 1.2;
const BOARD_PIXELS_PER_MINUTE = 1.4;
const BOARD_MAX_PIXELS_PER_MINUTE = 2.4;
const BOARD_MIN_TIMELINE_CONTENT_HEIGHT = 520;
const TIMELINE_EDGE_PADDING = 20;
const DAY_END_LIMIT = 24 * 60;

export interface AcademicTimelineSegment {
  start: number;
  end: number;
  pixelStart: number;
  pixelEnd: number;
  compressed: boolean;
}

export interface AcademicTimelineScale {
  start: number;
  end: number;
  height: number;
  segments: AcademicTimelineSegment[];
  compressedGaps: AcademicTimelineSegment[];
  toPixels: (minute: number) => number;
  fromPixels: (pixel: number) => number;
}

interface AcademicTimelineScaleOptions {
  pixelsPerMinute?: number;
  maxPixelsPerMinute?: number;
  minimumContentHeight?: number;
  edgePadding?: number;
}

/**
 * Shared continuous scale for every weekday. Real empty time is intentionally
 * never collapsed: consecutive lessons touch, while real pauses stay visible.
 */
export const buildAcademicTimelineScale = (
  start: number,
  end: number,
  _occupied: Array<{ start: number; end: number }>,
  options: AcademicTimelineScaleOptions = {}
): AcademicTimelineScale => {
  const duration = Math.max(0, end - start);
  const basePixelsPerMinute = options.pixelsPerMinute ?? PIXELS_PER_MINUTE;
  const desiredPixelsPerMinute = duration
    ? Math.max(
        basePixelsPerMinute,
        (options.minimumContentHeight || 0) / duration
      )
    : basePixelsPerMinute;
  const pixelsPerMinute = Math.min(
    options.maxPixelsPerMinute ?? Number.POSITIVE_INFINITY,
    desiredPixelsPerMinute
  );
  const edgePadding = Math.max(0, options.edgePadding || 0);
  const contentHeight = duration * pixelsPerMinute;
  const height = contentHeight + edgePadding * 2;
  const segments: AcademicTimelineSegment[] = [
    {
      start,
      end,
      pixelStart: edgePadding,
      pixelEnd: edgePadding + contentHeight,
      compressed: false,
    },
  ];
  const toPixels = (minute: number) => {
    const bounded = Math.max(start, Math.min(end, minute));
    return edgePadding + (bounded - start) * pixelsPerMinute;
  };
  const fromPixels = (pixel: number) => {
    const bounded = Math.max(
      edgePadding,
      Math.min(edgePadding + contentHeight, pixel)
    );
    return start + (bounded - edgePadding) / pixelsPerMinute;
  };

  return {
    start,
    end,
    height,
    segments,
    compressedGaps: [],
    toPixels,
    fromPixels,
  };
};

export interface AcademicBoardTimeSlot {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  order?: number;
  isBreak?: boolean;
  isActive?: boolean;
  educationalLevel?: { id?: string; name?: string; code?: string };
}

export interface AcademicBoardClassroom {
  id: string;
  name: string;
  isActive?: boolean;
}

export interface AcademicSchedulePlacement {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  /** Optional legacy anchor. Exact times are always the source of truth. */
  timeSlotId?: string;
  classroomId?: string;
}

const KEYBOARD_DIRECTIONS = new Set<string>([
  KeyboardCode.Down,
  KeyboardCode.Right,
  KeyboardCode.Up,
  KeyboardCode.Left,
]);

/** Moves a keyboard-driven card between the real five-minute drop targets. */
export const academicScheduleKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { context }
) => {
  if (!KEYBOARD_DIRECTIONS.has(event.code)) return undefined;

  const { active, collisionRect, droppableContainers, droppableRects, over } =
    context;
  if (!active || !collisionRect) return undefined;

  event.preventDefault();
  const directionalContainers = droppableContainers
    .getEnabled()
    .filter(container => {
      const placement = container.data.current?.placement;
      const rect = droppableRects.get(container.id);
      if (!placement || !rect) return false;

      switch (event.code) {
        case KeyboardCode.Down:
          return rect.top > collisionRect.top;
        case KeyboardCode.Up:
          return rect.top < collisionRect.top;
        case KeyboardCode.Left:
          return rect.left < collisionRect.left;
        case KeyboardCode.Right:
          return rect.left > collisionRect.left;
        default:
          return false;
      }
    });

  const collisions = closestCorners({
    active,
    collisionRect,
    droppableRects,
    droppableContainers: directionalContainers,
    pointerCoordinates: null,
  });
  let closestId = getFirstCollision(collisions, 'id');
  if (closestId === over?.id && collisions.length > 1)
    closestId = collisions[1].id;
  if (closestId == null) return undefined;

  const targetRect = droppableRects.get(closestId);
  return targetRect ? { x: targetRect.left, y: targetRect.top } : undefined;
};

interface Props {
  mode: 'week' | 'rooms';
  sessions: AcademicSession[];
  groups: TeachingGroupListItem[];
  timeSlots: AcademicBoardTimeSlot[];
  classrooms: AcademicBoardClassroom[];
  canCreate: boolean;
  canEditSession: (session: AcademicSession) => boolean;
  onCreate: (placement: AcademicSchedulePlacement) => void;
  onMove: (
    session: AcademicSession,
    placement: AcademicSchedulePlacement
  ) => void;
  onEdit: (session: AcademicSession) => void;
  onOpenGroup?: (group: TeachingGroupListItem) => void;
  onChangeTeacher?: (group: TeachingGroupListItem) => void;
  onArchive: (session: AcademicSession) => void;
}

export const academicSessionTimeSlotId = (
  session: AcademicSession
): string | undefined => session.timeSlotId || session.timeSlot?.id;

export const academicSessionClassroomId = (
  session: AcademicSession
): string | undefined => session.classroomId || session.classroom?.id;

const sessionTitle = (
  session: AcademicSession,
  group?: TeachingGroupListItem
) =>
  teachingGroupOptionLabel({
    name: group?.name,
    subjectName: session.subjectName || group?.subjectName,
    courseName: group?.courseName,
    subject: group?.subject,
  });

const stableColor = (value: string) => {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1)
    hash = (hash << 5) - hash + value.charCodeAt(index);
  return BLOCK_COLORS[Math.abs(hash) % BLOCK_COLORS.length];
};

const recurrenceLabel = (value?: string) =>
  ({
    weekly: 'Semanal',
    alternating: 'Semana A/B',
    fortnightly: 'Quincenal',
    one_off: 'Puntual',
  })[value || ''] || 'Recurrencia no indicada';

const floorTo = (value: number, step: number) =>
  Math.floor(value / step) * step;
const ceilTo = (value: number, step: number) => Math.ceil(value / step) * step;
const snapTo = (value: number, step: number) => Math.round(value / step) * step;

const activeSlotForStart = (
  start: number,
  slots: AcademicBoardTimeSlot[]
): AcademicBoardTimeSlot | undefined =>
  slots.find(slot => {
    const slotStart = scheduleTimeToMinutes(slot.startTime);
    return slot.isActive !== false && slotStart === start;
  });

const sessionIntervalWithSlotFallback = (
  session: AcademicSession,
  slotsById: Map<string, AcademicBoardTimeSlot>
) => {
  const canonical = scheduleSessionInterval(session);
  if (canonical) return canonical;
  const slot = slotsById.get(academicSessionTimeSlotId(session) || '');
  const start = scheduleTimeToMinutes(slot?.startTime);
  const end = scheduleTimeToMinutes(slot?.endTime);
  return start !== null && end !== null && end > start ? { start, end } : null;
};

interface TimelineColumnDefinition {
  id: string;
  dayOfWeek: number;
  dayLabel: string;
  shortLabel: string;
  classroomId?: string;
  classroomName?: string;
}

interface PositionedSession {
  session: AcademicSession;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

/** Greedy lanes, recalculated per overlap group so separate periods stay wide. */
export const layoutAcademicSessions = (
  entries: Array<{
    session: AcademicSession;
    start: number;
    end: number;
  }>
): PositionedSession[] => {
  const sorted = [...entries].sort(
    (left, right) =>
      left.start - right.start ||
      left.end - right.end ||
      left.session.id.localeCompare(right.session.id)
  );
  const result: PositionedSession[] = [];
  let cursor = 0;
  while (cursor < sorted.length) {
    let groupEnd = sorted[cursor].end;
    let groupLimit = cursor + 1;
    while (groupLimit < sorted.length && sorted[groupLimit].start < groupEnd) {
      groupEnd = Math.max(groupEnd, sorted[groupLimit].end);
      groupLimit += 1;
    }
    const laneEnds: number[] = [];
    const group = sorted.slice(cursor, groupLimit).map(entry => {
      let lane = laneEnds.findIndex(end => end <= entry.start);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(entry.end);
      } else laneEnds[lane] = entry.end;
      return { ...entry, lane };
    });
    const lanes = Math.max(1, laneEnds.length);
    result.push(...group.map(entry => ({ ...entry, lanes })));
    cursor = groupLimit;
  }
  return result;
};

interface BlockProps {
  positioned: PositionedSession;
  scale: AcademicTimelineScale;
  group?: TeachingGroupListItem;
  roomName: string;
  editable: boolean;
  onEdit: () => void;
  onResize: (endMinute: number) => void;
  onOpenGroup?: () => void;
  onChangeTeacher?: () => void;
  onArchive: () => void;
}

const ScheduleBlock: React.FC<BlockProps> = ({
  positioned,
  scale,
  group,
  roomName,
  editable,
  onEdit,
  onResize,
  onOpenGroup,
  onChangeTeacher,
  onArchive,
}) => {
  const { session, start, end, lane, lanes } = positioned;
  const [resizeEnd, setResizeEnd] = useState<number>();
  const resizeEndRef = useRef<number>();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: `academic-session:${session.id}`,
      disabled: !editable,
      data: { sessionId: session.id },
    });
  const title = sessionTitle(session, group);
  const subject = session.subjectName || group?.subjectName;
  const course = group?.courseName || group?.subject?.course?.name;
  const teacher =
    group?.teachers?.find(item => item.role === 'primary')?.displayName ||
    group?.teachers?.[0]?.displayName;
  const configuredColor =
    group?.subjectColor || group?.subject?.color || session.subjectColor;
  const automaticAccent = stableColor(
    group?.subjectId || session.subjectAssignmentId || session.id
  );
  const colors = getSubjectColor(
    subject || title,
    configuredColor || automaticAccent
  );
  const effectiveEnd = resizeEnd ?? end;
  const duration = effectiveEnd - start;
  const top = scale.toPixels(start);
  const height = Math.max(18, scale.toPixels(effectiveEnd) - top);
  const laneWidth = 100 / lanes;
  const menuItems = [
    {
      key: 'edit',
      icon: <ClockCircleOutlined />,
      label: 'Cambiar hora, duración o aula',
    },
    ...(onChangeTeacher
      ? [
          {
            key: 'teacher',
            icon: <UserSwitchOutlined />,
            label: 'Cambiar profesor principal',
          },
        ]
      : []),
    { type: 'divider' as const },
    {
      key: 'archive',
      icon: <StopOutlined />,
      label: 'Quitar del horario',
      danger: true,
    },
  ];
  const onMenuClick = ({ key }: { key: string }) => {
    if (key === 'edit') onEdit();
    else if (key === 'teacher') onChangeTeacher?.();
    else if (key === 'archive') onArchive();
  };
  const updateResizePreview = (nextEnd: number) => {
    const bounded = Math.max(
      start + MIN_DURATION_MINUTES,
      Math.min(DAY_END_LIMIT - 1, start + MAX_DURATION_MINUTES, nextEnd)
    );
    resizeEndRef.current = bounded;
    setResizeEnd(bounded);
  };
  const startPointerResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!editable) return;
    event.preventDefault();
    event.stopPropagation();
    const originY = event.clientY;
    const originalEnd = effectiveEnd;
    resizeEndRef.current = originalEnd;
    const onPointerMove = (pointerEvent: PointerEvent) => {
      const nextEnd = snapTo(
        scale.fromPixels(
          scale.toPixels(originalEnd) + pointerEvent.clientY - originY
        ),
        INTERACTION_SNAP_MINUTES
      );
      updateResizePreview(nextEnd);
    };
    const finish = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      const nextEnd = resizeEndRef.current ?? originalEnd;
      resizeEndRef.current = undefined;
      setResizeEnd(undefined);
      if (nextEnd !== end) onResize(nextEnd);
    };
    const cancel = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      resizeEndRef.current = undefined;
      setResizeEnd(undefined);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
  };
  const resizeWithKeyboard = (
    event: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    const step = event.shiftKey ? GUIDE_MINUTES : INTERACTION_SNAP_MINUTES;
    let nextEnd: number | undefined;
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft')
      nextEnd = end - step;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight')
      nextEnd = end + step;
    if (event.key === 'Home') nextEnd = start + MIN_DURATION_MINUTES;
    if (nextEnd === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onResize(
      Math.max(
        start + MIN_DURATION_MINUTES,
        Math.min(DAY_END_LIMIT - 1, start + MAX_DURATION_MINUTES, nextEnd)
      )
    );
  };

  return (
    <article
      ref={setNodeRef}
      className='academic-schedule-block'
      style={{
        transform: transform
          ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
          : undefined,
        opacity: isDragging ? 0.45 : 1,
        zIndex: isDragging || resizeEnd !== undefined ? 20 : 3,
        top,
        height,
        left: `calc(${lane * laneWidth}% + 2px)`,
        width: `calc(${laneWidth}% - 4px)`,
        borderColor: colors.border,
        borderLeftColor: colors.border,
        backgroundColor: colors.background,
        color: colors.text,
        '--academic-schedule-accent': colors.border,
      } as React.CSSProperties}
      data-subject-color={colors.border}
      data-subject-color-source={configuredColor ? 'configured' : 'automatic'}
      aria-label={`${title}. ${scheduleMinutesToTime(start)}–${scheduleMinutesToTime(effectiveEnd)}, ${duration} minutos. ${subject || 'Asignatura no disponible'}. ${course || 'Curso no disponible'}. ${roomName}. ${recurrenceLabel(session.recurrenceType)}`}
    >
      <div className='academic-schedule-block__header'>
        {editable && (
          <button
            type='button'
            className='academic-schedule-icon-button academic-schedule-drag-handle'
            {...listeners}
            {...attributes}
            aria-label={`Mover ${title}. Hora actual ${scheduleMinutesToTime(start)}`}
            title='Arrastrar para mover en pasos de 5 minutos'
          >
            <DragOutlined />
          </button>
        )}
        {onOpenGroup ? (
          <button
            type='button'
            onClick={onOpenGroup}
            className='academic-schedule-block__title-button'
            aria-label={`Abrir ficha del grupo ${title}`}
          >
            <strong>{title}</strong>
          </button>
        ) : (
          <strong className='academic-schedule-block__title'>{title}</strong>
        )}
        {editable && (
          <Dropdown
            trigger={['click']}
            menu={{ items: menuItems, onClick: onMenuClick }}
          >
            <Button
              type='text'
              size='small'
              icon={<MoreOutlined />}
              aria-label={`Más acciones para ${title}`}
              onPointerDown={event => event.stopPropagation()}
              onClick={event => event.stopPropagation()}
              className='academic-schedule-block__menu'
            />
          </Dropdown>
        )}
      </div>
      <div className='academic-schedule-block__time'>
        {scheduleMinutesToTime(start)}–{scheduleMinutesToTime(effectiveEnd)} ·{' '}
        {duration} min
      </div>
      {height >= 62 && subject && !title.includes(subject) && (
        <div className='academic-schedule-block__secondary'>{subject}</div>
      )}
      {height >= 78 && (
        <div className='academic-schedule-block__secondary'>
          {roomName}
          {teacher ? ` · ${teacher}` : ''}
        </div>
      )}
      {height >= 105 && (
        <Space size={[3, 2]} wrap className='academic-schedule-block__tags'>
          <Tag>{recurrenceLabel(session.recurrenceType)}</Tag>
          <Tag color={session.status === 'active' ? 'green' : 'default'}>
            {session.status === 'active'
              ? 'Activa'
              : session.status || 'Sin estado'}
          </Tag>
        </Space>
      )}
      {editable && (
        <button
          type='button'
          role='slider'
          aria-label={`Ajustar duración de ${title}. ${duration} minutos`}
          aria-valuemin={MIN_DURATION_MINUTES}
          aria-valuemax={Math.min(
            MAX_DURATION_MINUTES,
            DAY_END_LIMIT - start - 1
          )}
          aria-valuenow={duration}
          aria-valuetext={`${scheduleMinutesToTime(start)}–${scheduleMinutesToTime(effectiveEnd)}, ${duration} minutos`}
          title='Arrastrar para cambiar duración. Flechas: 5 min; Mayús + flechas: 30 min'
          className='academic-schedule-resize-handle'
          onPointerDown={startPointerResize}
          onKeyDown={resizeWithKeyboard}
        >
          <VerticalAlignBottomOutlined aria-hidden />
        </button>
      )}
    </article>
  );
};

interface DropZoneProps {
  column: TimelineColumnDefinition;
  minute: number;
  scale: AcademicTimelineScale;
  slots: AcademicBoardTimeSlot[];
  blockedByBreak: boolean;
}

const TimelineDropZone: React.FC<DropZoneProps> = ({
  column,
  minute,
  scale,
  slots,
  blockedByBreak,
}) => {
  const canFitMinimumDuration =
    minute + MIN_DURATION_MINUTES <= DAY_END_LIMIT - 1;
  const startTime = scheduleMinutesToTime(minute);
  const endTime = scheduleMinutesToTime(
    Math.min(DAY_END_LIMIT - 1, minute + DEFAULT_DURATION_MINUTES)
  );
  const anchor = activeSlotForStart(minute, slots);
  const placement: AcademicSchedulePlacement = {
    dayOfWeek: column.dayOfWeek,
    startTime,
    endTime,
    timeSlotId: anchor?.id,
    classroomId: column.classroomId,
  };
  const { setNodeRef, isOver } = useDroppable({
    id: `academic-time-target:${column.id}:${minute}`,
    disabled: blockedByBreak || !canFitMinimumDuration,
    data: { placement },
  });

  return (
    <div
      ref={setNodeRef}
      className={`academic-schedule-drop-zone${isOver ? ' academic-schedule-drop-zone--over' : ''}`}
      style={{
        top: scale.toPixels(minute),
        height: Math.max(
          0.75,
          scale.toPixels(minute + INTERACTION_SNAP_MINUTES) -
            scale.toPixels(minute)
        ),
      }}
    ></div>
  );
};

interface TimelineCreateControlsProps {
  column: TimelineColumnDefinition;
  scale: AcademicTimelineScale;
  guideMinutes: number[];
  slots: AcademicBoardTimeSlot[];
  breakIntervals: Array<{ start: number; end: number; name: string }>;
  onCreate: Props['onCreate'];
}

/**
 * Creation controls live in their own overlay. A five-minute drop target is
 * intentionally much shorter than the minimum accessible button size, so a
 * button nested inside it would be covered by the following sibling targets.
 */
const TimelineCreateControls: React.FC<TimelineCreateControlsProps> = ({
  column,
  scale,
  guideMinutes,
  slots,
  breakIntervals,
  onCreate,
}) => (
  <div className='academic-schedule-creation-layer'>
    {guideMinutes.map(minute => {
      const blockedByBreak = breakIntervals.some(
        interval => minute >= interval.start && minute < interval.end
      );
      const canFitMinimumDuration =
        minute < scale.end &&
        minute + MIN_DURATION_MINUTES <= DAY_END_LIMIT - 1;
      if (blockedByBreak || !canFitMinimumDuration) return null;

      const startTime = scheduleMinutesToTime(minute);
      const endTime = scheduleMinutesToTime(
        Math.min(DAY_END_LIMIT - 1, minute + DEFAULT_DURATION_MINUTES)
      );
      const anchor = activeSlotForStart(minute, slots);
      const placement: AcademicSchedulePlacement = {
        dayOfWeek: column.dayOfWeek,
        startTime,
        endTime,
        timeSlotId: anchor?.id,
        classroomId: column.classroomId,
      };
      const day = column.dayLabel.toLocaleLowerCase('es');
      const label = `Crear clase completa el ${day} a las ${startTime}${
        column.classroomName ? ` en ${column.classroomName}` : ''
      }`;

      return (
        <button
          key={minute}
          type='button'
          className='academic-schedule-add-button'
          style={{ top: scale.toPixels(minute) + 2 }}
          onClick={() => onCreate(placement)}
          aria-label={label}
          title={label}
        >
          <PlusOutlined aria-hidden />
        </button>
      );
    })}
  </div>
);

interface TimelineColumnProps {
  column: TimelineColumnDefinition;
  scale: AcademicTimelineScale;
  guideMinutes: number[];
  snapMinutes: number[];
  breakIntervals: Array<{ start: number; end: number; name: string }>;
  sessions: PositionedSession[];
  slots: AcademicBoardTimeSlot[];
  groupsById: Map<string, TeachingGroupListItem>;
  classroomName: (session: AcademicSession) => string;
  canCreate: boolean;
  canEditSession: Props['canEditSession'];
  onCreate: Props['onCreate'];
  onMove: Props['onMove'];
  onEdit: Props['onEdit'];
  onOpenGroup?: Props['onOpenGroup'];
  onChangeTeacher?: Props['onChangeTeacher'];
  onArchive: Props['onArchive'];
}

const TimelineColumn: React.FC<TimelineColumnProps> = ({
  column,
  scale,
  guideMinutes,
  snapMinutes,
  breakIntervals,
  sessions,
  slots,
  groupsById,
  classroomName,
  canCreate,
  canEditSession,
  onCreate,
  onMove,
  onEdit,
  onOpenGroup,
  onChangeTeacher,
  onArchive,
}) => (
  <section
    role='gridcell'
    aria-label={`${column.dayLabel}${column.classroomName ? `, ${column.classroomName}` : ''}`}
    className='academic-schedule-timeline-column'
    style={{ height: scale.height }}
  >
    {guideMinutes.map(minute => (
      <div
        key={`guide:${minute}`}
        aria-hidden
        className={`academic-schedule-guide${minute % 60 === 0 ? ' academic-schedule-guide--hour' : ''}`}
        style={{ top: scale.toPixels(minute) }}
      />
    ))}
    {breakIntervals.map(item => (
      <div
        key={`${item.name}:${item.start}:${item.end}`}
        className='academic-schedule-break'
        style={{
          top: scale.toPixels(item.start),
          height: scale.toPixels(item.end) - scale.toPixels(item.start),
        }}
        aria-label={`${item.name}, ${scheduleMinutesToTime(item.start)}–${scheduleMinutesToTime(item.end)}`}
        title={item.name}
      />
    ))}
    {snapMinutes.map(minute => {
      const absoluteMinute = minute + scale.start;
      const blockedByBreak = breakIntervals.some(
        interval =>
          absoluteMinute >= interval.start && absoluteMinute < interval.end
      );
      return (
        <TimelineDropZone
          key={absoluteMinute}
          column={column}
          minute={absoluteMinute}
          scale={scale}
          slots={slots}
          blockedByBreak={blockedByBreak}
        />
      );
    })}
    {canCreate && (
      <TimelineCreateControls
        column={column}
        scale={scale}
        guideMinutes={guideMinutes}
        slots={slots}
        breakIntervals={breakIntervals}
        onCreate={onCreate}
      />
    )}
    {sessions.map(positioned => {
      const { session, start, end } = positioned;
      const group = groupsById.get(session.subjectAssignmentId);
      const editable = canEditSession(session);
      return (
        <ScheduleBlock
          key={session.id}
          positioned={positioned}
          scale={scale}
          group={group}
          roomName={classroomName(session)}
          editable={editable}
          onEdit={() => onEdit(session)}
          onResize={nextEnd =>
            onMove(session, {
              dayOfWeek: session.dayOfWeek,
              startTime: scheduleMinutesToTime(start),
              endTime: scheduleMinutesToTime(nextEnd),
              timeSlotId: activeSlotForStart(start, slots)?.id,
              classroomId: academicSessionClassroomId(session),
            })
          }
          onOpenGroup={
            group && onOpenGroup ? () => onOpenGroup(group) : undefined
          }
          onChangeTeacher={
            editable && group && onChangeTeacher
              ? () => onChangeTeacher(group)
              : undefined
          }
          onArchive={() => onArchive(session)}
        />
      );
    })}
  </section>
);

const AcademicScheduleBoard: React.FC<Props> = ({
  mode,
  sessions,
  groups,
  timeSlots,
  classrooms,
  canCreate,
  canEditSession,
  onCreate,
  onMove,
  onEdit,
  onOpenGroup,
  onChangeTeacher,
  onArchive,
}) => {
  const [roomFilter, setRoomFilter] = useState<string[]>([]);
  const [levelFilter, setLevelFilter] = useState<string>();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: academicScheduleKeyboardCoordinates,
    })
  );
  const slots = useMemo(
    () =>
      [...timeSlots]
        .filter(
          slot =>
            slot.isActive !== false &&
            (!levelFilter || slot.educationalLevel?.id === levelFilter)
        )
        .sort(
          (left, right) =>
            (left.order ?? Number.MAX_SAFE_INTEGER) -
              (right.order ?? Number.MAX_SAFE_INTEGER) ||
            left.startTime.localeCompare(right.startTime) ||
            left.endTime.localeCompare(right.endTime)
        ),
    [levelFilter, timeSlots]
  );
  const slotsById = useMemo(
    () => new Map(timeSlots.map(slot => [slot.id, slot])),
    [timeSlots]
  );
  const levelOptions = useMemo(() => {
    const levels = new Map<string, string>();
    timeSlots
      .filter(slot => slot.isActive !== false)
      .forEach(slot => {
        const id = slot.educationalLevel?.id;
        if (id)
          levels.set(
            id,
            slot.educationalLevel?.name ||
              slot.educationalLevel?.code ||
              'Nivel sin nombre'
          );
      });
    return [...levels].map(([value, label]) => ({ value, label }));
  }, [timeSlots]);
  const groupsById = useMemo(
    () => new Map(groups.map(group => [group.id, group])),
    [groups]
  );
  const roomsById = useMemo(
    () => new Map(classrooms.map(room => [room.id, room])),
    [classrooms]
  );
  const activeRooms = classrooms.filter(room => room.isActive !== false);
  const scheduledRoomIds = useMemo(
    () =>
      new Set(
        sessions
          .map(session => academicSessionClassroomId(session))
          .filter((roomId): roomId is string => Boolean(roomId))
      ),
    [sessions]
  );
  const occupiedRooms = activeRooms.filter(room => scheduledRoomIds.has(room.id));
  const defaultRooms = occupiedRooms.length
    ? occupiedRooms
    : activeRooms.slice(0, 4);
  const visibleRooms = roomFilter.length
    ? activeRooms.filter(room => roomFilter.includes(room.id))
    : defaultRooms;
  const canModifyBoard =
    canCreate || sessions.some(session => canEditSession(session));
  const sessionById = useMemo(
    () => new Map(sessions.map(session => [session.id, session])),
    [sessions]
  );
  const intervalsBySessionId = useMemo(() => {
    const map = new Map<string, { start: number; end: number }>();
    sessions.forEach(session => {
      const interval = sessionIntervalWithSlotFallback(session, slotsById);
      if (interval) map.set(session.id, interval);
    });
    return map;
  }, [sessions, slotsById]);
  const slotIntervals = useMemo(
    () =>
      slots.flatMap(slot => {
        const start = scheduleTimeToMinutes(slot.startTime);
        const end = scheduleTimeToMinutes(slot.endTime);
        return start !== null && end !== null && end > start
          ? [{ slot, start, end }]
          : [];
      }),
    [slots]
  );
  const timelineBounds = useMemo(() => {
    const starts = [
      ...slotIntervals.map(item => item.start),
      ...[...intervalsBySessionId.values()].map(item => item.start),
    ];
    const ends = [
      ...slotIntervals.map(item => item.end),
      ...[...intervalsBySessionId.values()].map(item => item.end),
    ];
    if (!starts.length || !ends.length) {
      // Invisible calculation placeholder: without configured slots or a
      // valid existing session the board renders an explanatory empty state,
      // never an invented school day.
      return { start: 0, end: GUIDE_MINUTES * 2, available: false };
    }
    const start = floorTo(Math.min(...starts), GUIDE_MINUTES);
    const end = ceilTo(Math.max(...ends), GUIDE_MINUTES);
    return {
      start,
      end: Math.max(start + GUIDE_MINUTES * 2, Math.min(DAY_END_LIMIT, end)),
      available: true,
    };
  }, [intervalsBySessionId, slotIntervals]);
  const guideMinutes = useMemo(() => {
    const result: number[] = [];
    for (
      let minute = timelineBounds.start;
      minute <= timelineBounds.end;
      minute += GUIDE_MINUTES
    )
      result.push(minute);
    return result;
  }, [timelineBounds]);
  const timelineScale = useMemo(
    () =>
      buildAcademicTimelineScale(
        timelineBounds.start,
        timelineBounds.end,
        [...intervalsBySessionId.values()],
        {
          pixelsPerMinute: BOARD_PIXELS_PER_MINUTE,
          maxPixelsPerMinute: BOARD_MAX_PIXELS_PER_MINUTE,
          minimumContentHeight: BOARD_MIN_TIMELINE_CONTENT_HEIGHT,
          edgePadding: TIMELINE_EDGE_PADDING,
        }
      ),
    [intervalsBySessionId, timelineBounds]
  );
  const snapMinutes = useMemo(() => {
    const result: number[] = [];
    for (
      let minute = 0;
      minute < timelineBounds.end - timelineBounds.start;
      minute += INTERACTION_SNAP_MINUTES
    )
      result.push(minute);
    return result;
  }, [timelineBounds]);
  const breakIntervals = useMemo(
    () =>
      slotIntervals
        .filter(item => item.slot.isBreak)
        .map(item => ({
          start: item.start,
          end: item.end,
          name: item.slot.name || 'Recreo',
        })),
    [slotIntervals]
  );
  const columns: TimelineColumnDefinition[] = useMemo(
    () =>
      mode === 'week'
        ? DAYS.map(day => ({
            id: `day:${day.value}`,
            dayOfWeek: day.value,
            dayLabel: day.label,
            shortLabel: day.short,
          }))
        : DAYS.flatMap(day =>
            visibleRooms.map(room => ({
              id: `room:${day.value}:${room.id}`,
              dayOfWeek: day.value,
              dayLabel: day.label,
              shortLabel: day.short,
              classroomId: room.id,
              classroomName: room.name,
            }))
          ),
    [mode, visibleRooms]
  );
  const sessionsByColumn = useMemo(() => {
    const map = new Map<string, PositionedSession[]>();
    columns.forEach(column => {
      const entries = sessions.flatMap(session => {
        if (session.dayOfWeek !== column.dayOfWeek) return [];
        if (
          column.classroomId &&
          academicSessionClassroomId(session) !== column.classroomId
        )
          return [];
        const interval = intervalsBySessionId.get(session.id);
        return interval ? [{ session, ...interval }] : [];
      });
      map.set(column.id, layoutAcademicSessions(entries));
    });
    return map;
  }, [columns, intervalsBySessionId, sessions]);
  const classroomName = (session: AcademicSession) =>
    session.classroomName ||
    session.classroom?.name ||
    roomsById.get(academicSessionClassroomId(session) || '')?.name ||
    'Sin aula';

  const handleDragEnd = (event: DragEndEvent) => {
    const sessionId = String(event.active.data.current?.sessionId || '').trim();
    const target = event.over?.data.current?.placement as
      | AcademicSchedulePlacement
      | undefined;
    const session = sessionById.get(sessionId);
    const interval = session && intervalsBySessionId.get(session.id);
    if (!session || !interval || !target) return;
    const targetStart = scheduleTimeToMinutes(target.startTime);
    if (targetStart === null) return;
    const duration = interval.end - interval.start;
    const targetEnd = targetStart + duration;
    if (targetEnd > DAY_END_LIMIT - 1) return;
    onMove(session, {
      ...target,
      endTime: scheduleMinutesToTime(targetEnd),
      timeSlotId: activeSlotForStart(targetStart, slots)?.id,
    });
  };

  const minColumnWidth = mode === 'rooms' ? 146 : 164;
  const boardMinWidth = 78 + Math.max(1, columns.length) * minColumnWidth;
  const timelineHeight = timelineScale.height;

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <Space direction='vertical' size='middle' style={{ width: '100%' }}>
        <Alert
          type='info'
          showIcon
          message={
            mode === 'rooms'
              ? canModifyBoard
                ? 'Horario flexible por aulas'
                : 'Horario por aulas'
              : 'Horario semanal flexible'
          }
          description={
            !canModifyBoard
              ? 'La altura y posición de cada bloque representan su hora real. Las líneas de 30 minutos son únicamente una guía visual.'
              : 'Las líneas de 30 minutos son una guía: cada clase puede durar 40, 45, 60 minutos o cualquier intervalo exacto. Arrastra para mover en pasos de 5 minutos, usa el asa inferior para cambiar la duración o abre el menú para escribir una hora exacta.'
          }
        />
        {levelOptions.length > 1 && (
          <Select
            allowClear
            aria-label='Filtrar guía por etapa o nivel educativo'
            placeholder='Todas las etapas y niveles'
            value={levelFilter}
            onChange={setLevelFilter}
            options={levelOptions}
            style={{ width: 'min(360px, 100%)' }}
          />
        )}
        {mode === 'rooms' && (
          <Space wrap>
            <Select
              mode='multiple'
              allowClear
              maxTagCount='responsive'
              aria-label='Filtrar aulas del horario'
              placeholder={
                occupiedRooms.length
                  ? `Aulas con clases (${occupiedRooms.length})`
                  : 'Primeras cuatro aulas'
              }
              value={roomFilter}
              onChange={setRoomFilter}
              options={activeRooms.map(room => ({
                value: room.id,
                label: room.name,
              }))}
              style={{ width: 'min(520px, calc(100vw - 64px))' }}
            />
            {activeRooms.length > visibleRooms.length &&
              roomFilter.length !== activeRooms.length && (
                <Button
                  size='small'
                  onClick={() =>
                    setRoomFilter(activeRooms.map(room => room.id))
                  }
                >
                  Mostrar todas ({activeRooms.length})
                </Button>
              )}
            {roomFilter.length > 0 && (
              <Button size='small' onClick={() => setRoomFilter([])}>
                {occupiedRooms.length
                  ? 'Volver a aulas con clases'
                  : 'Volver a las primeras 4'}
              </Button>
            )}
          </Space>
        )}
        {mode === 'rooms' &&
          activeRooms.length > visibleRooms.length &&
          !roomFilter.length && (
          <Text type='secondary'>
            {occupiedRooms.length
              ? `Se muestran automáticamente las ${occupiedRooms.length} aulas que ya tienen clases, de ${activeRooms.length} disponibles.`
              : `Se muestran las primeras ${visibleRooms.length} de ${activeRooms.length} aulas.`}{' '}
            Puedes elegir cualquier combinación en el filtro.
          </Text>
        )}
        {!timelineBounds.available ? (
          <Empty description='No hay franjas horarias configuradas. Administración debe crear al menos una franja para dibujar el horario.' />
        ) : mode === 'rooms' && !visibleRooms.length ? (
          <Empty description='No hay aulas disponibles para la selección actual' />
        ) : (
          <div
            className='container-scroll-x academic-schedule-scroll academic-schedule-scroll--page-height'
            role='region'
            tabIndex={0}
            aria-label={
              mode === 'rooms'
                ? 'Rejilla flexible del horario por aulas'
                : 'Rejilla flexible del horario semanal'
            }
            data-testid={
              mode === 'rooms'
                ? 'academic-room-schedule'
                : 'academic-weekly-schedule'
            }
          >
            <div
              role='grid'
              aria-label={
                mode === 'rooms'
                  ? 'Horario por días, aulas y horas exactas'
                  : 'Horario semanal por días y horas exactas'
              }
              style={{ minWidth: boardMinWidth }}
            >
              <div
                role='row'
                className='academic-schedule-header-row'
                style={{
                  gridTemplateColumns: `78px repeat(${Math.max(1, columns.length)}, minmax(${minColumnWidth}px, 1fr))`,
                }}
              >
                <div
                  role='columnheader'
                  className='academic-schedule-time-head'
                >
                  Hora
                </div>
                {columns.map(column => (
                  <div
                    key={column.id}
                    role='columnheader'
                    className='academic-schedule-column-head'
                    aria-label={`${column.dayLabel}${column.classroomName ? `, ${column.classroomName}` : ''}`}
                  >
                    <strong>{column.shortLabel}</strong>
                    {column.classroomName && (
                      <span>{column.classroomName}</span>
                    )}
                  </div>
                ))}
              </div>
              <div
                role='row'
                className='academic-schedule-body-row'
                style={{
                  gridTemplateColumns: `78px repeat(${Math.max(1, columns.length)}, minmax(${minColumnWidth}px, 1fr))`,
                }}
              >
                <div
                  role='rowheader'
                  className='academic-schedule-time-gutter'
                  style={{ height: timelineHeight }}
                  aria-label={`${scheduleMinutesToTime(timelineBounds.start)}–${scheduleMinutesToTime(timelineBounds.end)}`}
                >
                  {guideMinutes.map(minute => (
                    <span
                      key={minute}
                      className={
                        minute % 60 === 0
                          ? 'academic-schedule-time-label academic-schedule-time-label--hour'
                          : 'academic-schedule-time-label'
                      }
                      style={{
                        top: timelineScale.toPixels(minute),
                      }}
                    >
                      {scheduleMinutesToTime(minute)}
                    </span>
                  ))}
                </div>
                {columns.map(column => (
                  <TimelineColumn
                    key={column.id}
                    column={column}
                    scale={timelineScale}
                    guideMinutes={guideMinutes}
                    snapMinutes={snapMinutes}
                    breakIntervals={breakIntervals}
                    sessions={sessionsByColumn.get(column.id) || []}
                    slots={slots}
                    groupsById={groupsById}
                    classroomName={classroomName}
                    canCreate={canCreate}
                    canEditSession={canEditSession}
                    onCreate={onCreate}
                    onMove={onMove}
                    onEdit={onEdit}
                    onOpenGroup={onOpenGroup}
                    onChangeTeacher={onChangeTeacher}
                    onArchive={onArchive}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
        {sessions.some(session => !intervalsBySessionId.has(session.id)) && (
          <Alert
            type='warning'
            showIcon
            message='Hay sesiones sin un intervalo horario válido'
            description='No se muestran en la rejilla hasta que Administración complete su hora de inicio y fin.'
          />
        )}
        <span className='academic-schedule-sr-only'>
          Cada bloque muestra su intervalo HH:mm–HH:mm y su duración. Las líneas
          aparecen cada 30 minutos, pero no limitan la duración.
        </span>
      </Space>
    </DndContext>
  );
};

export default AcademicScheduleBoard;
