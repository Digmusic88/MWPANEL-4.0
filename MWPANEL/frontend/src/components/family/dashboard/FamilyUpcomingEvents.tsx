import { useEffect, useState } from 'react';
import { CalendarOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { SectionCard, EmptyState } from '@/components/ui';
import apiClient from '@/services/apiClient';

interface UpcomingEvent {
  id: string;
  title: string;
  startDate: string;
  type: string;
}

// Solo tokens --mw-* (constraint de diseño): mapeo de tipo de evento a color semántico.
const TYPE_COLOR: Record<string, string> = {
  evaluation: 'var(--mw-error)',
  deadline: 'var(--mw-error)',
  meeting: 'var(--mw-info)',
  reminder: 'var(--mw-info)',
  activity: 'var(--mw-success)',
  test_yourself: 'var(--mw-success)',
  holiday: 'var(--mw-warning)',
  festival: 'var(--mw-warning)',
  excursion: 'var(--mw-warning)',
};

export default function FamilyUpcomingEvents() {
  const nav = useNavigate();
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await apiClient.get('/calendar/upcoming', { params: { days: 7 } });
        if (!cancelled) setEvents(Array.isArray(data) ? data.slice(0, 4) : []);
      } catch {
        // Fail-soft: el widget de eventos no debe romper el panel.
        if (!cancelled) setEvents([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <SectionCard
      title="Próximos eventos"
      icon={<CalendarOutlined />}
      extra={(
        <span
          role="button"
          tabIndex={0}
          onClick={() => nav('/family/calendar')}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav('/family/calendar'); } }}
          style={{ cursor: 'pointer', fontSize: 13, color: 'var(--mw-primary)' }}
        >
          Ver calendario
        </span>
      )}
      loading={loading}
    >
      {!loading && events.length === 0 ? (
        <EmptyState icon={<CalendarOutlined />} title="Sin eventos próximos" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {events.map((ev) => (
            <div key={ev.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: TYPE_COLOR[ev.type] || 'var(--mw-primary)',
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontSize: 13,
                  color: 'var(--mw-text)',
                  flex: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {ev.title}
              </span>
              <span style={{ fontSize: 12, color: 'var(--mw-text-muted)', flexShrink: 0 }}>
                {dayjs(ev.startDate).format('DD MMM')}
              </span>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}
