import type { ReactNode } from 'react';

export interface MobileNavItem {
  key: string;
  icon: ReactNode;
  label: string;
  active: boolean;
  badge?: number;
  badgeAriaLabel?: string;
}

export interface MobileBottomNavProps {
  items: MobileNavItem[];
  onNavigate: (path: string) => void;
  showLabels?: boolean;
}

const getAccessibleLabel = (item: MobileNavItem) => {
  if (item.badge === undefined || item.badge <= 0) return item.label;
  return `${item.label}: ${item.badge} ${item.badgeAriaLabel ?? 'pendientes'}`;
};

const MobileBottomNav = ({
  items,
  onNavigate,
  showLabels = false,
}: MobileBottomNavProps) => (
  <nav
    className={`mw-mobile-bottom-nav${showLabels ? ' mw-mobile-bottom-nav--labels' : ''}`}
    aria-label='Navegación principal móvil'
  >
    {items.map(item => (
      <button
        key={item.key}
        type='button'
        className={`mw-mobile-bottom-nav__item${item.active ? ' active' : ''}`}
        aria-label={getAccessibleLabel(item)}
        aria-current={item.active ? 'page' : undefined}
        onClick={() => onNavigate(item.key)}
      >
        {item.badge !== undefined && item.badge > 0 && (
          <span className='mw-mobile-bottom-nav__badge' aria-hidden='true'>
            {item.badge > 99 ? '99+' : item.badge}
          </span>
        )}
        <span className='mw-mobile-bottom-nav__icon' aria-hidden='true'>
          {item.icon}
        </span>
        <span className='mw-mobile-bottom-nav__label'>{item.label}</span>
      </button>
    ))}
  </nav>
);

export default MobileBottomNav;
