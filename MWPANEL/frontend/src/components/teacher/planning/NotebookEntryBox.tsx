import { useEffect, useRef, useState } from 'react';
import { Input, Checkbox } from 'antd';
import { NotebookBacking } from '../../../services/notebookBacking';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Props {
  backing: NotebookBacking;
  section: { id: string; name: string };
  date: string;
  initialContent: string;
  initialDone: boolean;
  color: string;
}

export default function NotebookEntryBox({ backing, section, date, initialContent, initialDone, color }: Props) {
  const [content, setContent] = useState(initialContent || '');
  const [isDone, setIsDone] = useState(!!initialDone);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Persistencia garantizada: closure SILENCIOSA que captura backing+apartado+fecha del momento
  // de la edición; se vacía en cambio de identidad / desmontaje sin feedback visual (evita que el
  // "Guardado ✓" de una clase salpique a la siguiente).
  const pending = useRef<(() => void) | null>(null);
  const lastSave = useRef<(() => void) | null>(null); // para "Reintentar"
  const mounted = useRef(true);

  const flushPending = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (pending.current) { pending.current(); pending.current = null; }
  };

  useEffect(() => {
    flushPending();
    if (savedTimer.current) { clearTimeout(savedTimer.current); savedTimer.current = null; }
    setContent(initialContent || '');
    setIsDone(!!initialDone);
    setSaveState('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backing.entityKey, section.id, date]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (savedTimer.current) { clearTimeout(savedTimer.current); savedTimer.current = null; }
      flushPending();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Guardado VISIBLE (con indicador) para la edición en vivo.
  const runSave = (b: NotebookBacking, sid: string, dt: string, c: string, d: boolean) => {
    if (mounted.current) setSaveState('saving');
    b.saveEntry(sid, dt, c, d)
      .then(() => {
        if (!mounted.current) return;
        setSaveState('saved');
        if (savedTimer.current) clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => { if (mounted.current) setSaveState('idle'); }, 1500);
      })
      .catch(() => { if (mounted.current) setSaveState('error'); });
  };

  const save = (c: string, d: boolean, immediate: boolean) => {
    const b = backing; const sid = section.id; const dt = date; // capturados AHORA
    pending.current = () => { b.saveEntry(sid, dt, c, d).catch(() => {}); }; // fallback silencioso para flush
    lastSave.current = () => runSave(b, sid, dt, c, d);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (immediate) {
      runSave(b, sid, dt, c, d);
      pending.current = null;
    } else {
      timer.current = setTimeout(() => {
        runSave(b, sid, dt, c, d);
        pending.current = null;
        timer.current = null;
      }, 700);
    }
  };

  return (
    <div style={{ borderLeft: `4px solid ${color}`, paddingLeft: 10, marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <strong style={{ color }}>{section.name}</strong>
        <Checkbox checked={isDone} onChange={(e) => { setIsDone(e.target.checked); save(content, e.target.checked, true); }}>Hecho</Checkbox>
      </div>
      <Input.TextArea
        value={content}
        autoSize={{ minRows: 2, maxRows: 6 }}
        placeholder={`Plan de ${section.name}…`}
        onChange={(e) => { setContent(e.target.value); save(e.target.value, isDone, false); }}
        onBlur={() => save(content, isDone, true)}
      />
      <div style={{ minHeight: 16, fontSize: 11, marginTop: 2, textAlign: 'right' }} aria-live="polite">
        {saveState === 'saving' && <span style={{ color: 'var(--mw-text-muted)' }}>Guardando…</span>}
        {saveState === 'saved' && <span style={{ color: 'var(--mw-success)' }}>Guardado ✓</span>}
        {saveState === 'error' && (
          <span style={{ color: 'var(--mw-error)' }}>
            No se pudo guardar ·{' '}
            <a onClick={() => lastSave.current?.()} style={{ color: 'var(--mw-error)', textDecoration: 'underline', cursor: 'pointer' }}>Reintentar</a>
          </span>
        )}
      </div>
    </div>
  );
}
