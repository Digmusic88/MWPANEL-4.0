import dayjs from 'dayjs';

export interface SchoolEvent {
  id: string;
  title: string;
  description?: string;
  startDate: string;
  type?: string;
  tags?: string[];
  location?: string;
}

const priority: Record<string, number> = {
  excursion: 100,
  holiday: 95,
  meeting: 90,
  evaluation: 80,
  deadline: 75,
  festival: 70,
  reminder: 65,
  general_event: 60,
  activity: 50,
};

export function chooseTodaySchoolEvent(events: SchoolEvent[], now = dayjs()): SchoolEvent | null {
  return [...events]
    .filter((event) => dayjs(event.startDate).isSame(now, 'day'))
    .sort((a, b) => {
      const birthdayA = /cumplea[nñ]os/i.test(`${a.title} ${(a.tags || []).join(' ')}`) ? 85 : 0;
      const birthdayB = /cumplea[nñ]os/i.test(`${b.title} ${(b.tags || []).join(' ')}`) ? 85 : 0;
      const weight = Math.max(priority[b.type || ''] || 0, birthdayB) - Math.max(priority[a.type || ''] || 0, birthdayA);
      return weight || dayjs(a.startDate).valueOf() - dayjs(b.startDate).valueOf();
    })[0] || null;
}
