import { describe, expect, it } from 'vitest';
import { UserRole } from '@/types/user';
import { buildMobileNavigationItems } from '../mobileNavigation';

describe('buildMobileNavigationItems', () => {
  it.each([
    [
      UserRole.STUDENT,
      '/student',
      [
        '/student',
        '/student/tasks',
        '/student/grades',
        '/student/messages',
        '/student/calendar',
      ],
    ],
    [
      UserRole.FAMILY,
      '/family',
      ['/family', '/family/attendance', '/family/messages'],
    ],
    [
      UserRole.TEACHER,
      '/teacher',
      [
        '/teacher',
        '/teacher/cuaderno',
        '/teacher/attendance',
        '/teacher/messages',
      ],
    ],
    [
      UserRole.ADMIN,
      '/admin',
      [
        '/admin',
        '/admin/students',
        '/admin/grades',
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
  ])('mantiene activo Mensajes en las vistas de conversación de %s', (role, pathname) => {
    const items = buildMobileNavigationItems(role, pathname);
    expect(items.find(item => item.label === 'Mensajes')?.active).toBe(true);
    expect(items.filter(item => item.active)).toHaveLength(1);
  });

  it('no muestra navegación para roles desconocidos', () => {
    expect(buildMobileNavigationItems('unknown', '/unknown')).toEqual([]);
    expect(buildMobileNavigationItems(undefined, '/')).toEqual([]);
  });
});
