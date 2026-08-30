import React from 'react';
import {
  AuditOutlined,
  BarChartOutlined,
  BookOutlined,
  CalendarOutlined,
  EditOutlined,
  FormOutlined,
  HomeOutlined,
  MessageOutlined,
  SolutionOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { UserRole } from '@/types/user';
import type { MobileNavItem } from './MobileBottomNav';

interface MobileNavigationCounts {
  unreadMessages?: number;
  pendingAttendance?: number;
}

const safeBadgeCount = (value: number | undefined) =>
  Number.isFinite(value) ? Math.max(0, Number(value)) : 0;

const isCurrentRoute = (pathname: string, target: string, exact = false) => {
  if (exact) return pathname === target || pathname === `${target}/`;
  return pathname === target || pathname.startsWith(`${target}/`);
};

const isMessagingRoute = (pathname: string, roleBasePath: string) =>
  ['messages', 'communications', 'group-chats'].some(segment =>
    isCurrentRoute(pathname, `${roleBasePath}/${segment}`)
  );

/**
 * Accesos directos de la barra móvil por rol.
 *
 * Las rutas son deliberadamente explícitas: Cuaderno es una herramienta del
 * profesor y no existe una ruta equivalente para el resto de roles.
 */
export const buildMobileNavigationItems = (
  role: UserRole | string | undefined,
  pathname: string,
  counts: MobileNavigationCounts = {}
): MobileNavItem[] => {
  const unreadMessages = safeBadgeCount(counts.unreadMessages);
  const pendingAttendance = safeBadgeCount(counts.pendingAttendance);

  switch (role) {
    case UserRole.ADMIN:
      return [
        {
          key: '/admin',
          icon: <HomeOutlined />,
          label: 'Inicio',
          active: isCurrentRoute(pathname, '/admin', true),
        },
        {
          key: '/admin/students',
          icon: <TeamOutlined />,
          label: 'Alumnado',
          active: isCurrentRoute(pathname, '/admin/students'),
        },
        {
          key: '/admin/grades',
          icon: <EditOutlined />,
          label: 'Calificaciones',
          active: isCurrentRoute(pathname, '/admin/grades'),
        },
        {
          key: '/admin/messages',
          icon: <MessageOutlined />,
          label: 'Mensajes',
          active: isMessagingRoute(pathname, '/admin'),
          badge: unreadMessages,
          badgeAriaLabel: 'mensajes sin leer',
        },
        {
          key: '/admin/calendar',
          icon: <CalendarOutlined />,
          label: 'Calendario',
          active: isCurrentRoute(pathname, '/admin/calendar'),
        },
      ];

    case UserRole.TEACHER:
      return [
        {
          key: '/teacher',
          icon: <HomeOutlined />,
          label: 'Inicio',
          active: isCurrentRoute(pathname, '/teacher', true),
        },
        {
          key: '/teacher/cuaderno',
          icon: <BookOutlined />,
          label: 'Cuaderno',
          active: isCurrentRoute(pathname, '/teacher/cuaderno'),
        },
        {
          key: '/teacher/attendance',
          icon: <AuditOutlined />,
          label: 'Asistencia',
          active: isCurrentRoute(pathname, '/teacher/attendance'),
          badge: pendingAttendance,
          badgeAriaLabel: 'solicitudes pendientes',
        },
        {
          key: '/teacher/messages',
          icon: <MessageOutlined />,
          label: 'Mensajes',
          active: isMessagingRoute(pathname, '/teacher'),
          badge: unreadMessages,
          badgeAriaLabel: 'mensajes sin leer',
        },
      ];

    case UserRole.STUDENT:
      return [
        {
          key: '/student',
          icon: <HomeOutlined />,
          label: 'Inicio',
          active: isCurrentRoute(pathname, '/student', true),
        },
        {
          key: '/student/tasks',
          icon: <FormOutlined />,
          label: 'Tareas',
          active: isCurrentRoute(pathname, '/student/tasks'),
        },
        {
          key: '/student/grades',
          icon: <BarChartOutlined />,
          label: 'Notas',
          active: isCurrentRoute(pathname, '/student/grades'),
        },
        {
          key: '/student/messages',
          icon: <MessageOutlined />,
          label: 'Mensajes',
          active: isMessagingRoute(pathname, '/student'),
          badge: unreadMessages,
          badgeAriaLabel: 'mensajes sin leer',
        },
        {
          key: '/student/calendar',
          icon: <CalendarOutlined />,
          label: 'Calendario',
          active: isCurrentRoute(pathname, '/student/calendar'),
        },
      ];

    case UserRole.FAMILY:
      return [
        {
          key: '/family',
          icon: <HomeOutlined />,
          label: 'Inicio',
          active: isCurrentRoute(pathname, '/family', true),
        },
        {
          key: '/family/attendance',
          icon: <SolutionOutlined />,
          label: 'Asistencia',
          active: isCurrentRoute(pathname, '/family/attendance'),
        },
        {
          key: '/family/messages',
          icon: <MessageOutlined />,
          label: 'Mensajes',
          active: isMessagingRoute(pathname, '/family'),
          badge: unreadMessages,
          badgeAriaLabel: 'mensajes sin leer',
        },
      ];

    default:
      return [];
  }
};
