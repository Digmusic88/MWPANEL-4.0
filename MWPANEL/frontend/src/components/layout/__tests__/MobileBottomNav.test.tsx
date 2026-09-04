import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import MobileBottomNav, { type MobileNavItem } from '../MobileBottomNav';

const createItems = (): MobileNavItem[] => [
  {
    key: '/inicio',
    icon: <span data-testid='inicio-icon' />,
    label: 'Inicio',
    active: true,
  },
  {
    key: '/mensajes',
    icon: <span data-testid='mensajes-icon' />,
    label: 'Mensajes',
    active: false,
    badge: 5,
    badgeAriaLabel: 'mensajes sin leer',
  },
  {
    key: '/cuaderno',
    icon: <span data-testid='cuaderno-icon' />,
    label: 'Cuaderno',
    active: false,
    badge: 0,
  },
  {
    key: '/notificaciones',
    icon: <span data-testid='notificaciones-icon' />,
    label: 'Notificaciones',
    active: false,
    badge: 120,
  },
];

describe('MobileBottomNav', () => {
  it('renderiza una navegación accesible y marca solamente la ruta activa', () => {
    render(<MobileBottomNav items={createItems()} onNavigate={vi.fn()} />);

    const navigation = screen.getByRole('navigation', {
      name: 'Navegación principal móvil',
    });
    const activeButton = within(navigation).getByRole('button', {
      name: 'Inicio',
    });
    const inactiveButton = within(navigation).getByRole('button', {
      name: 'Mensajes: 5 mensajes sin leer',
    });

    expect(activeButton).toHaveAttribute('type', 'button');
    expect(activeButton).toHaveAttribute('aria-current', 'page');
    expect(activeButton).toHaveClass('active');
    expect(inactiveButton).not.toHaveAttribute('aria-current');
    expect(within(activeButton).getByText('Inicio')).toHaveClass(
      'mw-mobile-bottom-nav__label'
    );
  });

  it('navega al pulsar y al activar un botón con el teclado', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<MobileBottomNav items={createItems()} onNavigate={onNavigate} />);

    await user.click(
      screen.getByRole('button', { name: 'Mensajes: 5 mensajes sin leer' })
    );

    const notebookButton = screen.getByRole('button', { name: 'Cuaderno' });
    notebookButton.focus();
    await user.keyboard('{Enter}');

    expect(onNavigate).toHaveBeenNthCalledWith(1, '/mensajes');
    expect(onNavigate).toHaveBeenNthCalledWith(2, '/cuaderno');
  });

  it('oculta badges vacíos y limita los superiores a 99', () => {
    render(<MobileBottomNav items={createItems()} onNavigate={vi.fn()} />);

    const messagesButton = screen.getByRole('button', {
      name: 'Mensajes: 5 mensajes sin leer',
    });
    const notebookButton = screen.getByRole('button', { name: 'Cuaderno' });
    const notificationsButton = screen.getByRole('button', {
      name: 'Notificaciones: 120 pendientes',
    });

    expect(
      messagesButton.querySelector('.mw-mobile-bottom-nav__badge')
    ).toHaveTextContent('5');
    expect(
      notebookButton.querySelector('.mw-mobile-bottom-nav__badge')
    ).not.toBeInTheDocument();
    expect(
      notificationsButton.querySelector('.mw-mobile-bottom-nav__badge')
    ).toHaveTextContent('99+');
    expect(notificationsButton).toHaveAccessibleName(
      'Notificaciones: 120 pendientes'
    );
  });

  it('puede mostrar los nombres bajo los iconos sin cambiar la variante por defecto', () => {
    const { rerender } = render(
      <MobileBottomNav items={createItems()} onNavigate={vi.fn()} showLabels />
    );

    const navigation = screen.getByRole('navigation', {
      name: 'Navegación principal móvil',
    });
    expect(navigation).toHaveClass('mw-mobile-bottom-nav--labels');

    rerender(<MobileBottomNav items={createItems()} onNavigate={vi.fn()} />);
    expect(navigation).not.toHaveClass('mw-mobile-bottom-nav--labels');
  });
});
