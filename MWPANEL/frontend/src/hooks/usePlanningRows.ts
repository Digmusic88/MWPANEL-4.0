import { useEffect, useState } from 'react';
import { planningNotebookService, ClassInstance } from '../services/planningNotebookService';
import { academiaService } from '../services/academiaService';

// Une mañana (nativo) + tarde (academia, si el profe la tiene) para las vistas de calendario.
// Fail-soft: si una fuente falla, la otra sigue renderizando. Guard `cancelled` evita que una
// respuesta obsoleta pise a una más nueva. Ordena por hora de inicio.
type Args =
  | { mode: 'day'; date: string; hasAcademia: boolean; tick: number }
  | { mode: 'week'; from: string; to: string; hasAcademia: boolean; tick: number };

export function usePlanningRows(args: Args): ClassInstance[] {
  const [rows, setRows] = useState<ClassInstance[]>([]);
  const key = args.mode === 'day' ? args.date : `${args.from}|${args.to}`;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const morningP: Promise<ClassInstance[]> = args.mode === 'day'
        ? planningNotebookService.getDay(args.date)
        : planningNotebookService.getWeek(args.from, args.to);
      const afternoonP: Promise<ClassInstance[]> = args.hasAcademia
        ? (args.mode === 'day' ? academiaService.notebookDay(args.date) : academiaService.notebookWeek(args.from, args.to))
        : Promise.resolve([]);
      const [m, a] = await Promise.allSettled([morningP, afternoonP]);
      if (cancelled) return;
      const morning = m.status === 'fulfilled' ? m.value.map((x) => ({ ...x, source: 'morning' as const })) : [];
      const afternoon = a.status === 'fulfilled' ? a.value : [];
      setRows([...morning, ...afternoon].sort((x, y) => x.startTime.localeCompare(y.startTime)));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, args.hasAcademia, args.tick]);
  return rows;
}
