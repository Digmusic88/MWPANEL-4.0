import React from 'react';
import { Button, Empty, Tag } from 'antd';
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

export interface GridTimeSlot { id: string; name: string; startTime: string; endTime: string; order: number; isBreak: boolean; }
export interface GridSession {
  id: string; dayOfWeek: number;
  timeSlot: GridTimeSlot;
  subjectAssignment: { id: string; name?: string | null; subject: { id: string; name: string }; teacher?: { user?: { profile?: { firstName?: string; lastName?: string } } }; classGroup?: { id: string; name: string } | null };
  classroom: { id: string; name: string; code: string };
}
const WEEKDAYS = [
  { key: 1, label: 'Lunes' }, { key: 2, label: 'Martes' }, { key: 3, label: 'Miércoles' },
  { key: 4, label: 'Jueves' }, { key: 5, label: 'Viernes' },
];

const teacherName = (s: GridSession) => {
  const p = s.subjectAssignment.teacher?.user?.profile;
  return p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() : '';
};

const Block: React.FC<{ session: GridSession; conflict: boolean; onDelete: (id: string) => void }> = ({ session, conflict, onDelete }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: session.id });
  const style: React.CSSProperties = {
    transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined,
    opacity: isDragging ? 0.4 : 1, cursor: 'grab', padding: '6px 8px', borderRadius: 'var(--mw-radius-md)',
    border: `2px solid ${conflict ? 'var(--mw-error)' : 'var(--mw-border-light)'}`,
    background: conflict ? 'rgba(255,0,0,0.06)' : 'var(--mw-surface)',
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      aria-label={`Mover ${session.subjectAssignment.name || session.subjectAssignment.subject.name}`}
    >
      <div style={{ fontWeight: 600, fontSize: 13 }}>
        {session.subjectAssignment.name || session.subjectAssignment.subject.name}
        {conflict && <Tag color="error" style={{ marginLeft: 4 }}>choque</Tag>}
      </div>
      <div style={{ fontSize: 11, color: 'var(--mw-text-secondary)' }}>
        {session.classroom.name} · {teacherName(session)}
      </div>
      <Button
        type="link"
        danger
        size="small"
        style={{ fontSize: 11, height: 'auto', padding: 0 }}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        onClick={(event) => { event.stopPropagation(); onDelete(session.id); }}
      >
        Quitar
      </Button>
    </div>
  );
};

const Cell: React.FC<{ day: number; timeSlot: GridTimeSlot; sessions: GridSession[]; conflictIds: Set<string>; onEmptyClick: (day: number, timeSlotId: string) => void; onDelete: (id: string) => void }> = ({ day, timeSlot, sessions, conflictIds, onEmptyClick, onDelete }) => {
  const dropId = `cell:${day}:${timeSlot.id}`;
  const { setNodeRef, isOver } = useDroppable({ id: dropId, disabled: timeSlot.isBreak });
  return (
    <td style={{ verticalAlign: 'top', padding: 4, minWidth: 150, background: isOver ? 'var(--mw-surface-hover)' : undefined }}>
      <div ref={setNodeRef} style={{ minHeight: 56 }}>
        {timeSlot.isBreak ? (
          <div style={{ textAlign: 'center', color: 'var(--mw-text-secondary)', fontSize: 12 }}>Recreo</div>
        ) : sessions.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {sessions.map(s => <Block key={s.id} session={s} conflict={conflictIds.has(s.id)} onDelete={onDelete} />)}
            <Button type="link" size="small" block onClick={() => onEmptyClick(day, timeSlot.id)}>
              + Añadir clase
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onEmptyClick(day, timeSlot.id)}
            aria-label={`Añadir clase el día ${day} en ${timeSlot.name}`}
            style={{
              width: '100%', minHeight: 56, border: '1px dashed var(--mw-border-light)',
              borderRadius: 'var(--mw-radius-md)', cursor: 'pointer', background: 'transparent',
              color: 'var(--mw-text-secondary)', fontSize: 18,
            }}
          >
            +
          </button>
        )}
      </div>
    </td>
  );
};

interface Props {
  timeSlots: GridTimeSlot[];
  sessions: GridSession[];
  conflictIds: Set<string>;
  onCreate: (day: number, timeSlotId: string) => void;
  onMove: (sessionId: string, day: number, timeSlotId: string) => void;
  onDelete: (sessionId: string) => void;
}

const EditableScheduleGrid: React.FC<Props> = ({ timeSlots, sessions, conflictIds, onCreate, onMove, onDelete }) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const byCell = React.useMemo(() => {
    const m: Record<string, GridSession[]> = {};
    sessions.forEach(s => { const k = `${s.dayOfWeek}:${s.timeSlot.id}`; (m[k] ||= []).push(s); });
    return m;
  }, [sessions]);

  if (!timeSlots.length) {
    return <Empty description="No hay franjas horarias definidas para este nivel. Créalas en Aulas/Franjas." />;
  }

  const handleDragEnd = (e: DragEndEvent) => {
    const sessionId = String(e.active.id);
    if (!e.over) return;
    const over = String(e.over.id); // "cell:day:timeSlotId"
    const [, dayStr, timeSlotId] = over.split(':');
    onMove(sessionId, Number(dayStr), timeSlotId);
  };

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 6, minWidth: 800 }}>
          <thead>
            <tr>
              <th style={{ width: 110 }}>Franja</th>
              {WEEKDAYS.map(d => <th key={d.key} style={{ textAlign: 'center' }}>{d.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {timeSlots.map(ts => (
              <tr key={ts.id}>
                <td style={{ textAlign: 'center', background: 'var(--mw-surface-hover)', borderRadius: 'var(--mw-radius-md)' }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{ts.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--mw-text-secondary)' }}>{ts.startTime?.slice(0,5)}–{ts.endTime?.slice(0,5)}</div>
                </td>
                {WEEKDAYS.map(d => (
                  <Cell key={`${d.key}:${ts.id}`} day={d.key} timeSlot={ts}
                        sessions={byCell[`${d.key}:${ts.id}`] || []} conflictIds={conflictIds}
                        onEmptyClick={onCreate} onDelete={onDelete} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DndContext>
  );
};

export default EditableScheduleGrid;

export function computeGridConflicts(sessions: GridSession[]): Set<string> {
  const overlap = (a: GridTimeSlot, b: GridTimeSlot) => a.startTime < b.endTime && b.startTime < a.endTime;
  const ids = new Set<string>();
  for (let i = 0; i < sessions.length; i++) {
    for (let j = i + 1; j < sessions.length; j++) {
      const a = sessions[i], b = sessions[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (!overlap(a.timeSlot, b.timeSlot)) continue;
      const sameRoom = a.classroom.id === b.classroom.id;
      const sameTeacher = teacherName(a) && teacherName(a) === teacherName(b);
      const sameGroup = a.subjectAssignment.classGroup?.id && a.subjectAssignment.classGroup?.id === b.subjectAssignment.classGroup?.id;
      if (sameRoom || sameTeacher || sameGroup) { ids.add(a.id); ids.add(b.id); }
    }
  }
  return ids;
}
