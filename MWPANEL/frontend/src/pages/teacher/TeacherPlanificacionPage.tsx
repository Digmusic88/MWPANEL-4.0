import { useEffect, useState } from 'react';
import { Tabs, Button, Space, DatePicker, Select, Input, Typography } from 'antd';
import { LeftOutlined, RightOutlined, SettingOutlined, CalendarOutlined, SearchOutlined, BookOutlined } from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import { Page, PageHeader, EmptyState } from '@/components/ui';
import ClassBlock from '../../components/teacher/planning/ClassBlock';
import ClassPlanModal from '../../components/teacher/planning/ClassPlanModal';
import SectionsManager from '../../components/teacher/planning/SectionsManager';
import { sectionColor } from '../../utils/notebookColors';
import { usePlanningRows } from '../../hooks/usePlanningRows';
import {
  planningNotebookService, ClassInstance, SearchResult, SubjectView as SubjectViewData, MySubject,
} from '../../services/planningNotebookService';
import { academiaService } from '../../services/academiaService';
import { nativeBacking } from '../../services/notebookBacking';

dayjs.extend(isoWeek);
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];

export default function TeacherPlanificacionPage() {
  const [tab, setTab] = useState('semana');
  const [anchor, setAnchor] = useState<Dayjs>(dayjs());
  const [selected, setSelected] = useState<ClassInstance | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [tick, setTick] = useState(0); // fuerza refetch al cerrar el modal
  const [hasAcademia, setHasAcademia] = useState(false);

  useEffect(() => {
    academiaService.myGroups().then((r) => setHasAcademia(!!r.hasAcademia)).catch(() => setHasAcademia(false));
  }, []);

  const openClass = (k: ClassInstance) => { setSelected(k); setModalOpen(true); };
  const closeModal = () => { setModalOpen(false); setTick((t) => t + 1); };

  return (
    <Page>
      <PageHeader title="Cuaderno Docente" subtitle="Planifica tus clases por apartados, día a día." />
      <Tabs
        activeKey={tab}
        onChange={setTab}
        destroyInactiveTabPane
        items={[
          { key: 'semana', label: 'Semana', children: <WeekView anchor={anchor} setAnchor={setAnchor} onOpen={openClass} tick={tick} hasAcademia={hasAcademia} /> },
          { key: 'dia', label: 'Día', children: <DayView anchor={anchor} setAnchor={setAnchor} onOpen={openClass} tick={tick} hasAcademia={hasAcademia} /> },
          { key: 'resumen', label: 'Resumen', children: <ResumenView anchor={anchor} setAnchor={setAnchor} tick={tick} hasAcademia={hasAcademia} /> },
          { key: 'asignatura', label: 'Por Asignatura', children: <SubjectView onOpen={openClass} tick={tick} /> },
          { key: 'buscar', label: 'Buscar', children: <SearchView hasAcademia={hasAcademia} onJump={(d) => { setAnchor(dayjs(d)); setTab('dia'); }} /> },
        ]}
      />
      <ClassPlanModal open={modalOpen} klass={selected} onClose={closeModal} />
    </Page>
  );
}

function NavBar({ anchor, setAnchor, step }: { anchor: Dayjs; setAnchor: (d: Dayjs) => void; step: 'week' | 'day' }) {
  const delta = step === 'week' ? 7 : 1;
  return (
    <Space style={{ marginBottom: 12 }} wrap>
      <Button icon={<LeftOutlined />} onClick={() => setAnchor(anchor.subtract(delta, 'day'))} />
      <Button onClick={() => setAnchor(dayjs())}>Hoy</Button>
      <Button icon={<RightOutlined />} onClick={() => setAnchor(anchor.add(delta, 'day'))} />
      <DatePicker value={anchor} onChange={(d) => d && setAnchor(d)} allowClear={false} />
    </Space>
  );
}

function WeekView({ anchor, setAnchor, onOpen, tick, hasAcademia }: { anchor: Dayjs; setAnchor: (d: Dayjs) => void; onOpen: (k: ClassInstance) => void; tick: number; hasAcademia: boolean }) {
  const from = anchor.startOf('isoWeek');
  const to = anchor.endOf('isoWeek');
  const rows = usePlanningRows({ mode: 'week', from: from.format('YYYY-MM-DD'), to: to.format('YYYY-MM-DD'), hasAcademia, tick });
  const byDay = (d: Dayjs) => rows.filter((r) => r.date === d.format('YYYY-MM-DD'));
  return (
    <div>
      <NavBar anchor={anchor} setAnchor={setAnchor} step="week" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const d = from.add(i, 'day');
          const items = byDay(d);
          return (
            <div key={i}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>{WEEKDAYS[i]} {d.format('DD')}</div>
              {items.length === 0
                ? <Typography.Text type="secondary">—</Typography.Text>
                : items.map((k) => <ClassBlock key={`${k.date}|${k.source}|${k.startTime}|${k.subjectName}`} klass={k} onClick={() => onOpen(k)} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DayView({ anchor, setAnchor, onOpen, tick, hasAcademia }: { anchor: Dayjs; setAnchor: (d: Dayjs) => void; onOpen: (k: ClassInstance) => void; tick: number; hasAcademia: boolean }) {
  const date = anchor.format('YYYY-MM-DD');
  const rows = usePlanningRows({ mode: 'day', date, hasAcademia, tick });
  return (
    <div>
      <NavBar anchor={anchor} setAnchor={setAnchor} step="day" />
      {rows.length === 0
        ? <EmptyState icon={<CalendarOutlined />} title="Sin clases este día" description="No hay clases en tu horario para esta fecha (o aún no se ha configurado el horario de mañana)." />
        : <div style={{ maxWidth: 520 }}>{rows.map((k) => <ClassBlock key={`${k.date}|${k.source}|${k.startTime}|${k.subjectName}`} klass={k} onClick={() => onOpen(k)} />)}</div>}
    </div>
  );
}

function ResumenView({ anchor, setAnchor, tick, hasAcademia }: { anchor: Dayjs; setAnchor: (d: Dayjs) => void; tick: number; hasAcademia: boolean }) {
  const date = anchor.format('YYYY-MM-DD');
  const rows = usePlanningRows({ mode: 'day', date, hasAcademia, tick });
  return (
    <div>
      <NavBar anchor={anchor} setAnchor={setAnchor} step="day" />
      {rows.length === 0 ? <EmptyState icon={<CalendarOutlined />} title="Nada planificado este día" description="Cuando tengas clases este día, aquí verás un resumen de los apartados rellenos." /> : rows.map((k) => {
        const filled = (k.sections || []).filter((s) => k.entries?.[s.id]?.content?.trim());
        return (
          <div key={`${k.date}|${k.source}|${k.startTime}|${k.subjectName}`} style={{ border: '1px solid var(--mw-border)', borderRadius: 'var(--mw-radius-lg)', padding: 12, marginBottom: 10 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              {k.startTime}-{k.endTime} · {k.subjectName}
              {k.source === 'afternoon' && <span style={{ fontSize: 11, background: 'var(--mw-warning)', color: '#fff', borderRadius: 'var(--mw-radius-sm)', padding: '0 6px', marginLeft: 6 }}>Tarde</span>}
            </div>
            {filled.length === 0
              ? <Typography.Text type="secondary">Sin apartados rellenos.</Typography.Text>
              : filled.map((s) => (
                <div key={s.id} style={{ borderLeft: `4px solid ${sectionColor(s.name)}`, paddingLeft: 8, marginBottom: 6 }}>
                  <strong style={{ color: sectionColor(s.name) }}>{s.name}{k.entries[s.id]?.isDone ? ' ✓' : ''}:</strong>{' '}
                  <span>{k.entries[s.id]?.content}</span>
                </div>
              ))}
          </div>
        );
      })}
    </div>
  );
}

function SubjectView({ onOpen, tick }: { onOpen: (k: ClassInstance) => void; tick: number }) {
  const [subjects, setSubjects] = useState<MySubject[]>([]);
  const [sel, setSel] = useState<string | undefined>();
  const [data, setData] = useState<SubjectViewData | null>(null);
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => { planningNotebookService.mySubjects().then(setSubjects).catch(() => setSubjects([])); }, []);
  const load = (id: string) => {
    const from = dayjs().subtract(1, 'month').format('YYYY-MM-DD');
    const to = dayjs().add(2, 'month').format('YYYY-MM-DD');
    planningNotebookService.getSubject(id, from, to).then(setData).catch(() => setData(null));
  };
  useEffect(() => { if (sel) load(sel); }, [tick]);

  const subjName = subjects.find((s) => s.subjectAssignmentId === sel)?.subjectName || '';
  const instances: ClassInstance[] = (data?.days || []).map((dd) => {
    const entries: Record<string, any> = {};
    (data!.sections || []).forEach((s) => {
      const v = data!.entries[`${dd.date}|${s.id}`];
      if (v) entries[s.id] = v;
    });
    return {
      date: dd.date, subjectAssignmentId: sel!, subjectName: subjName,
      startTime: dd.startTime, endTime: dd.endTime, sections: data!.sections, entries,
    };
  });

  return (
    <div>
      <Space style={{ marginBottom: 12, width: '100%' }} wrap>
        <Select
          style={{ width: 'min(480px, 100%)', minWidth: 0 }}
          placeholder="Elige una asignatura"
          value={sel}
          onChange={(v) => { setSel(v); load(v); }}
          popupMatchSelectWidth={false}
          options={subjects.map((s) => ({
            value: s.subjectAssignmentId,
            label: `${s.subjectName}${s.courseName ? ' — ' + s.courseName : ''}${s.groupName ? ' · ' + s.groupName : ''}`,
          }))}
        />
        {sel && <Button icon={<SettingOutlined />} onClick={() => setManageOpen(true)}>Gestionar apartados</Button>}
      </Space>

      {!sel ? (
        <EmptyState icon={<BookOutlined />} title="Elige una asignatura" description="Selecciona una de tus asignaturas para ver o crear su cuaderno de apartados y su plan por fechas." />
      ) : instances.length === 0 ? (
        <Typography.Text type="secondary">
          Aún no hay clases en el horario para esta asignatura. Puedes crear ya sus apartados con «Gestionar apartados»;
          cuando se configure el horario, aparecerán aquí y en las vistas Semana/Día para planificar por fecha.
        </Typography.Text>
      ) : (
        <div style={{ maxWidth: 520 }}>{instances.map((k, i) => <ClassBlock key={i} klass={k} onClick={() => onOpen(k)} />)}</div>
      )}

      {sel && (
        <SectionsManager
          open={manageOpen}
          backing={nativeBacking(sel)}
          sections={data?.sections || []}
          onClose={() => setManageOpen(false)}
          onChanged={() => load(sel)}
        />
      )}
    </div>
  );
}

function SearchView({ onJump, hasAcademia }: { onJump: (date: string) => void; hasAcademia: boolean }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState(false);

  // Debounce ~300ms + cancelación: no busca en cada tecla ni deja que una respuesta obsoleta
  // pise a otra más nueva. Mezcla mañana (nativo) + tarde (academia) fail-soft.
  useEffect(() => {
    const value = q.trim();
    if (!value) { setResults([]); setSearched(false); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const [m, a] = await Promise.allSettled([
        planningNotebookService.search(value),
        hasAcademia ? academiaService.notebookSearch(value) : Promise.resolve([] as SearchResult[]),
      ]);
      if (cancelled) return;
      const morning = m.status === 'fulfilled' ? m.value.map((x) => ({ ...x, source: 'morning' as const })) : [];
      const afternoon = a.status === 'fulfilled' ? a.value : [];
      setResults([...morning, ...afternoon].sort((x, y) => (x.date < y.date ? 1 : -1)));
      setSearched(true);
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q, hasAcademia]);

  const renderSnippet = (snippet: string) =>
    snippet.split(/\[\[HL\]\]|\[\[\/HL\]\]/).map((part, i) => (i % 2 === 1 ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>));
  return (
    <div>
      <Input.Search placeholder="Buscar en tus planes… (p.ej. writing página 34)" value={q} onChange={(e) => setQ(e.target.value)} allowClear style={{ maxWidth: 480, marginBottom: 12 }} />
      {!q.trim() ? (
        <EmptyState icon={<SearchOutlined />} title="Busca en todos tus planes" description="Escribe palabras clave para encontrar el plan de cualquier apartado y saltar a su día." />
      ) : searched && results.length === 0 ? (
        <EmptyState icon={<SearchOutlined />} title="Sin resultados" description={`No se encontró nada para «${q.trim()}».`} />
      ) : results.map((r, i) => (
        <div key={i} onClick={() => onJump(r.date)} style={{ cursor: 'pointer', borderBottom: '1px solid var(--mw-border-light)', padding: '8px 0' }}>
          <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span>{r.date} · {r.subjectName} · {r.sectionName}{r.isDone ? ' ✓' : ''}</span>
            {r.source === 'afternoon' && <span style={{ fontSize: 11, background: 'var(--mw-warning)', color: '#fff', borderRadius: 'var(--mw-radius-sm)', padding: '0 6px' }}>Tarde</span>}
          </div>
          <div>{renderSnippet(r.snippet)}</div>
        </div>
      ))}
    </div>
  );
}
