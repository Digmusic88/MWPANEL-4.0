import { describe, expect, it } from 'vitest';
import { UserRole } from '@/types/user';
import {
  buildMobileNavigationItems,
  getSidebarSelectedKey,
} from '../mobileNavigation';

describe('buildMobileNavigationItems', () => {
  it.each([
    [
      UserRole.STUDENT,
      '/student',
      [
        '/student',
        '/student/tasks',
        '/student/grades',
        '/student/schedule',
        '/student/messages',
      ],
    ],
    [
      UserRole.FAMILY,
      '/family',
      ['/family', '/family/attendance', '/family/schedule', '/family/messages'],
    ],
    [
      UserRole.TEACHER,
      '/teacher',
      [
        '/teacher',
        '/teacher/cuaderno',
        '/teacher/attendance',
        '/teacher/schedule',
        '/teacher/messages',
      ],
    ],
    [
      UserRole.ADMIN,
      '/admin',
      [
        '/admin',
        '/admin/students',
        '/admin/academic-organization',
        '/admin/messages',
        '/admin/calendar',
      ],
    ],
  ])('crea accesos válidos para el rol %s', (role, pathname, expectedPaths) => {
    const items = buildMobileNavigationItems(role, pathname);
    expect(items.map(item => item.key)).toEqual(expectedPaths);
    expect(items.filter(item => item.active).map(item => item.key)).toEqual([
      pathname,
    ]);
  });

  it.each([
    [UserRole.ADMIN, '/admin/academic-organization', 'Organización'],
    [UserRole.TEACHER, '/teacher/schedule', 'Horario'],
    [UserRole.STUDENT, '/student/schedule', 'Horario'],
    [UserRole.FAMILY, '/family/schedule', 'Horario'],
  ])(
    'muestra y activa el acceso académico principal de %s en %s',
    (role, pathname, label) => {
      const items = buildMobileNavigationItems(role, pathname);
      expect(items.find(item => item.label === label)).toMatchObject({
        key: pathname,
        active: true,
      });
      expect(items.filter(item => item.active)).toHaveLength(1);
    }
  );

  it.each([
    ['/admin/academic-organization', 'academic-organization'],
    ['/admin/schedules', 'schedules'],
    ['/teacher/schedule', 'schedule'],
    ['/teacher/groups', 'groups'],
    ['/student/schedule', 'schedule'],
    ['/family/schedule', 'schedule'],
    ['/admin', 'dashboard'],
  ])('resalta en el lateral la sección de %s', (pathname, expectedKey) => {
    expect(getSidebarSelectedKey(pathname)).toBe(expectedKey);
  });

  it('añade Cuaderno solo al profesor y lo marca en su ruta', () => {
    const teacherItems = buildMobileNavigationItems(
      UserRole.TEACHER,
      '/teacher/cuaderno'
    );

    expect(teacherItems.find(item => item.label === 'Cuaderno')).toMatchObject({
      key: '/teacher/cuaderno',
      active: true,
    });

    for (const role of [UserRole.ADMIN, UserRole.STUDENT, UserRole.FAMILY]) {
      expect(
        buildMobileNavigationItems(role, `/${role}`).some(
          item => item.label === 'Cuaderno'
        )
      ).toBe(false);
    }
  });

  it('limita el menú móvil del profesor a los cinco accesos solicitados', () => {
    const teacherItems = buildMobileNavigationItems(
      UserRole.TEACHER,
      '/teacher'
    );

    expect(teacherItems.map(item => item.label)).toEqual([
      'Home',
      'Cuaderno',
      'Asistencia',
      'Horario',
      'Mensajes',
    ]);
  });

  it('conserva los contadores, normaliza negativos y no confunde prefijos de ruta', () => {
    const teacherItems = buildMobileNavigationItems(
      UserRole.TEACHER,
      '/teacher/messages/archive',
      {
        unreadMessages: 120,
        pendingAttendance: -2,
      }
    );

    expect(
      teacherItems.find(item => item.key === '/teacher/messages')
    ).toMatchObject({ active: true, badge: 120 });
    expect(
      teacherItems.find(item => item.key === '/teacher/attendance')
    ).toMatchObject({ active: false, badge: 0 });

    const studentItems = buildMobileNavigationItems(
      UserRole.STUDENT,
      '/student/tasks-extra'
    );
    expect(studentItems.some(item => item.active)).toBe(false);
  });

  it.each([
    [UserRole.ADMIN, '/admin/group-chats'],
    [UserRole.TEACHER, '/teacher/communications'],
    [UserRole.TEACHER, '/teacher/group-chats'],
    [UserRole.STUDENT, '/student/group-chats'],
    [UserRole.FAMILY, '/family/group-chats'],
  ])(
    'mantiene activo Mensajes en las vistas de conversación de %s',
    (role, pathname) => {
      const items = buildMobileNavigationItems(role, pathname);
      expect(items.find(item => item.label === 'Mensajes')?.active).toBe(true);
      expect(items.filter(item => item.active)).toHaveLength(1);
    }
  );

  it('no muestra navegación para roles desconocidos', () => {
    expect(buildMobileNavigationItems('unknown', '/unknown')).toEqual([]);
    expect(buildMobileNavigationItems(undefined, '/')).toEqual([]);
  });
});
