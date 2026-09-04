import { useEffect, useState, type ReactNode } from 'react';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import {
  CoffeeOutlined,
  MoonOutlined,
  SunOutlined,
} from '@ant-design/icons';
import './dashboard-home.css';

dayjs.locale('es');

interface DashboardHeroProps {
  name: string;
  roleLabel: string;
  description: string;
  context?: ReactNode;
  actions?: ReactNode;
  variant: 'teacher' | 'student' | 'family' | 'admin';
}

const greeting = () => {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 14) {
    return { text: 'Buenos días', icon: <SunOutlined /> };
  }
  if (hour >= 14 && hour < 20) {
    return { text: 'Buenas tardes', icon: <CoffeeOutlined /> };
  }
  return { text: 'Buenas noches', icon: <MoonOutlined /> };
};

export default function DashboardHero({
  name,
  roleLabel,
  description,
  context,
  actions,
  variant,
}: DashboardHeroProps) {
  const welcome = greeting();
  const [mobileGreetingSize, setMobileGreetingSize] = useState<number>();
  const rawDate = dayjs().format('dddd, D [de] MMMM [de] YYYY');
  const date = rawDate.charAt(0).toUpperCase() + rawDate.slice(1);

  useEffect(() => {
    const fitGreeting = () => {
      if (window.innerWidth > 767) {
        setMobileGreetingSize(undefined);
        return;
      }
      const textLength = Math.max(16, `${welcome.text}, ${name}`.length);
      const availableWidth = Math.max(180, window.innerWidth - 116);
      setMobileGreetingSize(Math.max(12, Math.min(25, availableWidth / (textLength * 0.54))));
    };
    fitGreeting();
    window.addEventListener('resize', fitGreeting);
    return () => window.removeEventListener('resize', fitGreeting);
  }, [name, welcome.text]);

  return (
    <section
      className={`mw-dashboard-hero mw-dashboard-hero--${variant}`}
      aria-labelledby={`${variant}-dashboard-title`}
    >
      <div className='mw-dashboard-hero__decoration' aria-hidden='true' />
      <div className='mw-dashboard-hero__content'>
        <span className='mw-dashboard-hero__eyebrow'>{roleLabel}</span>
        <h1
          id={`${variant}-dashboard-title`}
          className='mw-dashboard-hero__title'
          style={mobileGreetingSize ? { fontSize: `${mobileGreetingSize}px` } : undefined}
        >
          <span className='mw-dashboard-hero__greeting-icon' aria-hidden='true'>
            {welcome.icon}
          </span>
          {welcome.text}, <span>{name}</span>
        </h1>
        <p className='mw-dashboard-hero__description'>{description}</p>
        <div className='mw-dashboard-hero__meta'>
          <span>{date}</span>
          {context && (
            <>
              <span className='mw-dashboard-hero__dot' aria-hidden='true' />
              <span>{context}</span>
            </>
          )}
        </div>
      </div>
      {actions && <div className='mw-dashboard-hero__actions'>{actions}</div>}
    </section>
  );
}
