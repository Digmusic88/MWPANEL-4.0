import { useCallback, useEffect, useState } from 'react';
import { CalendarOutlined, EnvironmentOutlined, GiftOutlined, NotificationOutlined, TeamOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import apiClient from '@/services/apiClient';
import { chooseTodaySchoolEvent, SchoolEvent } from './schoolTodayRules';

const iconFor = (event: SchoolEvent) => {
  if (/cumplea[nñ]os/i.test(`${event.title} ${(event.tags || []).join(' ')}`)) return <GiftOutlined />;
  if (event.type === 'excursion') return <EnvironmentOutlined />;
  if (event.type === 'meeting') return <TeamOutlined />;
  if (event.type === 'reminder' || event.type === 'deadline') return <NotificationOutlined />;
  return <CalendarOutlined />;
};

export default function SchoolTodayCard() {
  const [event, setEvent] = useState<SchoolEvent | null>(null);
  const load = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/calendar/upcoming', { params: { days: 1 } });
      setEvent(chooseTodaySchoolEvent(Array.isArray(data) ? data : []));
    } catch { setEvent(null); }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener('mw:academic-updated', load);
    return () => { window.clearInterval(timer); window.removeEventListener('mw:academic-updated', load); };
  }, [load]);
  if (!event) return null;
  const time = dayjs(event.startDate).format('HH:mm');
  return <aside className="mw-school-today" aria-label="Hoy en el colegio">
    <span className="mw-school-today__icon" aria-hidden="true">{iconFor(event)}</span>
    <div className="min-w-0 flex-1"><strong>Hoy en el colegio</strong><p title={event.title}>{event.title}{event.location ? ` · ${event.location}` : ''}</p></div>
    {time !== '00:00' && <span className="mw-school-today__time">{time}</span>}
  </aside>;
}
