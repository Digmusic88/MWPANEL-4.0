import React from 'react';
import { Empty } from 'antd';
import {
  DndContext,
  useDraggable,
  useDroppable,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { GridSession, GridTimeSlot } from '@/components/EditableScheduleGrid';

const WEEKDAYS = [
  { key: 1, label: 'Lunes' }, { key: 2, label: 'Martes' }, { key: 3, label: 'Miércoles' },
  { key: 4, label: 'Jueves' }, { key: 5, label: 'Viernes' },
];

const RoomBlock: React.FC<{ s: GridSession; conflict: boolean }> = ({ s, conflict }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: s.id });
  const style: React.CSSProperties = {
    transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
    opacity: isDragging ? 0.4 : 1, cursor: 'grab', padding: '4px 6px', borderRadius: 'var(--mw-radius-md)',
    border: `2px solid ${conflict ? 'var(--mw-error)' : 'var(--mw-border-light)'}`,
    background: conflict ? 'rgba(255,0,0,0.06)' : 'var(--mw-surface)', fontSize: 12,
  };
  const grupo = s.subjectAssignment.classGroup?.name;
  return <div
    ref={setNodeRef}
    style={style}
    {...listeners}
    {...attributes}
    aria-label={`Mover ${s.subjectAssignment.name || s.subjectAssignment.subject.name}${grupo ? `, grupo ${grupo}` : ''}`}
  >
    {s.subjectAssignment.name || s.subjectAssignment.subject.name}{grupo ? ` · ${grupo}` : ''}
  </div>;
};

const RoomCell: React.FC<{ roomId: string; day: number; timeSlot: GridTimeSlot; sessions: GridSession[]; conflictIds: Set<string> }> = ({ roomId, day, timeSlot, sessions, conflictIds }) => {
  const { setNodeRef, isOver } = useDroppable({ id: `rcell:${roomId}:${day}:${timeSlot.id}`, disabled: timeSlot.isBreak });
  return (
    <td style={{ verticalAlign: 'top', padding: 3, minWidth: 130, background: isOver ? 'var(--mw-surface-hover)' : undefined }}>
      <div ref={setNodeRef} style={{ minHeight: 40, display: 'flex', flexDirection: 'column', gap: 3 }}>
        {timeSlot.isBreak ? <div style={{ fontSize: 11, color: 'var(--mw-text-secondary)', textAlign: 'center' }}>—</div>
          : sessions.length ? sessions.map(s => <RoomBlock key={s.id} s={s} conflict={conflictIds.has(s.id)} />)
          : <div style={{ minHeight: 40, border: '1px dashed var(--mw-border-light)', borderRadius: 'var(--mw-radius-md)' }} />}
      </div>
    </td>
  );
};

interface Props {
  classrooms: { id: string; name: string }[];
  timeSlots: GridTimeSlot[];
  sessions: GridSession[];
  conflictIds: Set<string>;
  onMove: (sessionId: string, patch: { classroomId: string; dayOfWeek: number; timeSlotId: string }) => void;
}

const EditableRoomGrid: React.FC<Props> = ({ classrooms, timeSlots, sessions, conflictIds, onMove }) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byCell = React.useMemo(() => {
    const m: Record<string, GridSession[]> = {};
    sessions.forEach(s => { const k = `${s.classroom.id}:${s.dayOfWeek}:${s.timeSlot.id}`; (m[k] ||= []).push(s); });
    return m;
  }, [sessions]);
  const placeable = timeSlots.filter(t => !t.isBreak);

  if (!classrooms.length || !timeSlots.length) return <Empty description="Faltan aulas o franjas horarias." />;

  const handleDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    const [, roomId, dayStr, timeSlotId] = String(e.over.id).split(':'); // rcell:room:day:slot
    onMove(String(e.active.id), { classroomId: roomId, dayOfWeek: Number(dayStr), timeSlotId });
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 4, minWidth: 900 }}>
          <thead><tr><th>Aula</th><th>Franja</th>{WEEKDAYS.map(d => <th key={d.key}>{d.label}</th>)}</tr></thead>
          <tbody>
            {classrooms.map(room => placeable.map((ts, i) => (
              <tr key={`${room.id}:${ts.id}`}>
                {i === 0 && <td rowSpan={placeable.length} style={{ fontWeight: 600, verticalAlign: 'top', padding: 6 }}>{room.name}</td>}
                <td style={{ fontSize: 11, color: 'var(--mw-text-secondary)' }}>{ts.startTime?.slice(0,5)}</td>
                {WEEKDAYS.map(d => (
                  <RoomCell key={`${room.id}:${d.key}:${ts.id}`} roomId={room.id} day={d.key} timeSlot={ts}
                            sessions={byCell[`${room.id}:${d.key}:${ts.id}`] || []} conflictIds={conflictIds} />
                ))}
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    </DndContext>
  );
};

export default EditableRoomGrid;
