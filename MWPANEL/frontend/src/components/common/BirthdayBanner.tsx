/**
 * @archivo: BirthdayBanner.tsx
 * @módulo: Components - Birthday Visual System
 * @función: Aviso de cumpleaños DISCRETO (toast flotante en esquina, no cubre el header)
 * @propósito: Felicitar al usuario el día de su cumpleaños de forma minimalista y elegante
 *
 * DISEÑO (rediseño 2026-07-13):
 * - Toast flotante compacto en la esquina inferior derecha (NO banner fijo superior).
 * - No se superpone ni cubre elementos del header ni de la plataforma.
 * - Mensaje corto; botón de cierre discreto (×) que persiste hasta el día siguiente.
 * - Solo tokens --mw-* (coherente con el sistema visual). Responsivo.
 *
 * INTEGRACIÓN:
 * - Se monta en DashboardLayout.tsx (<BirthdayBanner />), sin reservar espacio en el layout.
 * - Usa birthdayService.ts para detección y persistencia. NO toca emails ni notificaciones.
 */

import React, { useState, useEffect } from 'react';
import { CloseOutlined } from '@ant-design/icons';
import { motion, AnimatePresence } from 'framer-motion';
import birthdayService from '../../services/birthdayService';
import { useAuth } from '../../hooks/useAuth';

interface BirthdayBannerProps {
  /** Clase CSS adicional */
  className?: string;
  /** (compat) Posición fija — el toast siempre flota en esquina; se mantiene por compatibilidad */
  fixed?: boolean;
  /** Mostrar animación de entrada (default: true) */
  animated?: boolean;
  /** Callback cuando se cierra */
  onClose?: () => void;
  /** Forzar mostrar para testing */
  forceShow?: boolean;
}

const BirthdayBanner: React.FC<BirthdayBannerProps> = ({
  className = '',
  animated = true,
  onClose,
  forceShow = false,
}) => {
  const { user } = useAuth();
  const [isVisible, setIsVisible] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [age, setAge] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (!user) {
      setIsVisible(false);
      return;
    }

    const userWithBirthday = {
      id: user.id,
      firstName: user.profile?.firstName || 'Usuario',
      lastName: user.profile?.lastName || '',
      dateOfBirth: user.profile?.dateOfBirth,
      role: user.role,
      email: user.email,
    };

    const isBirthday = forceShow || birthdayService.isBirthdayToday(userWithBirthday);
    const isDismissed = birthdayService.isBannerDismissed(user.id);

    if (isBirthday && !isDismissed) {
      setFirstName(userWithBirthday.firstName);
      setAge(
        userWithBirthday.dateOfBirth
          ? birthdayService.calculateAge(userWithBirthday.dateOfBirth)
          : undefined,
      );
      setIsVisible(true);
    } else {
      setIsVisible(false);
    }
  }, [user, forceShow]);

  const handleClose = () => {
    if (user) {
      birthdayService.dismissBanner(user.id);
    }
    setIsVisible(false);
    onClose?.();
  };

  if (!isVisible) {
    return null;
  }

  const subline =
    age != null
      ? `Cumples ${age} años · ¡disfruta tu día! 🎉`
      : '¡Que tengas un día maravilloso! 🎉';

  const card = (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        maxWidth: 300,
        padding: '12px 14px',
        background: 'var(--mw-surface)',
        border: '1px solid var(--mw-border)',
        borderLeft: '3px solid var(--mw-primary)',
        borderRadius: 'var(--mw-radius-lg)',
        boxShadow: '0 6px 20px -6px rgba(30,30,48,0.18)',
      }}
    >
      <span style={{ fontSize: 20, lineHeight: 1.2, flexShrink: 0 }}>🎂</span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--mw-text)' }}>
          ¡Feliz cumpleaños, {firstName}!
        </div>
        <div style={{ fontSize: 12, color: 'var(--mw-text-secondary)', marginTop: 2 }}>
          {subline}
        </div>
      </div>
      <button
        type="button"
        aria-label="Cerrar felicitación"
        onClick={handleClose}
        style={{
          flexShrink: 0,
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          color: 'var(--mw-text-muted)',
          padding: 2,
          lineHeight: 1,
          borderRadius: 'var(--mw-radius-sm)',
        }}
      >
        <CloseOutlined style={{ fontSize: 11 }} />
      </button>
    </div>
  );

  return (
    <div
      className={className}
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        zIndex: 1000,
        maxWidth: 'calc(100vw - 40px)',
      }}
    >
      <AnimatePresence>
        {animated ? (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', damping: 22, stiffness: 320 } }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0.25 } }}
          >
            {card}
          </motion.div>
        ) : (
          card
        )}
      </AnimatePresence>
    </div>
  );
};

/**
 * Hook para saber si el aviso de cumpleaños está visible (por si un padre lo necesita).
 * Ya NO ajusta el layout: el aviso flota en esquina y no ocupa espacio del contenido.
 */
export const useBirthdayBanner = () => {
  const { user } = useAuth();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!user) {
      setIsVisible(false);
      return;
    }

    const userWithBirthday = {
      id: user.id,
      firstName: user.profile?.firstName || 'Usuario',
      lastName: user.profile?.lastName || '',
      dateOfBirth: user.profile?.dateOfBirth,
      role: user.role,
      email: user.email,
    };

    const isBirthday = birthdayService.isBirthdayToday(userWithBirthday);
    const isDismissed = birthdayService.isBannerDismissed(user.id);

    setIsVisible(isBirthday && !isDismissed);
  }, [user]);

  return {
    isVisible,
    shouldAdjustLayout: false,
  };
};

export default BirthdayBanner;
