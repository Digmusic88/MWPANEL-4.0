import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useNotificationStore } from '../store/notificationStore';
import { useAuthStore } from '../store/authStore';

/** Removes only the API path suffix; it must not corrupt hosts such as api.example.org. */
export const getRealtimeBaseUrl = (apiUrl?: string): string => {
  const normalized = (apiUrl || '').trim().replace(/\/+$/, '');
  return normalized.replace(/\/api$/, '');
};

const WS_URL = getRealtimeBaseUrl(import.meta.env.VITE_API_URL);

interface BadgeUpdatePayload {
  messages?: number;
  notifications?: number;
}

interface NewMessagePayload {
  messageId: string;
  senderId: string;
  senderName: string;
  subject: string;
  preview: string;
  type: 'direct' | 'group' | 'announcement';
  unreadCount: number;
}

interface NewNotificationPayload {
  notificationId: string;
  title: string;
  content: string;
  type: string;
  actionUrl?: string;
  unreadCount: number;
}

export interface AcademicUpdatePayload {
  entityType:
    | 'teaching_assignment'
    | 'group'
    | 'membership'
    | 'session'
    | 'transfer'
    | 'subject'
    | 'attendance_request';
  entityId: string;
  action: string;
  version?: number;
  effectiveAt?: string;
  correlationId: string;
}

const academicEntityTypes = new Set<AcademicUpdatePayload['entityType']>([
  'teaching_assignment',
  'group',
  'membership',
  'session',
  'transfer',
  'subject',
  'attendance_request',
]);

const isBadgeCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const isAcademicUpdate = (
  payload: unknown
): payload is AcademicUpdatePayload => {
  if (!payload || typeof payload !== 'object') return false;
  const candidate = payload as Partial<AcademicUpdatePayload>;
  return (
    academicEntityTypes.has(
      candidate.entityType as AcademicUpdatePayload['entityType']
    ) &&
    typeof candidate.entityId === 'string' &&
    candidate.entityId.length > 0 &&
    typeof candidate.action === 'string' &&
    candidate.action.length > 0 &&
    typeof candidate.correlationId === 'string' &&
    candidate.correlationId.length > 0
  );
};

// useUnreadMessages is mounted by several layout widgets. Sharing one socket
// prevents duplicate academic refreshes and redundant authenticated connections.
const realtimeConsumers = new Set<symbol>();
let sharedSocket: Socket | null = null;
let sharedToken: string | null = null;

const disconnectSharedSocket = () => {
  sharedSocket?.disconnect();
  sharedSocket = null;
  sharedToken = null;
};

const connectSharedSocket = (token: string) => {
  if (sharedSocket && sharedToken === token) return;
  disconnectSharedSocket();

  const socket = io(`${WS_URL}/ws`, {
    auth: { token: `Bearer ${token}` },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 2000,
    reconnectionAttempts: 10,
  });

  sharedSocket = socket;
  sharedToken = token;

  socket.on('connect', () => {
    console.debug('[WS] Conectado al servidor de notificaciones');
    void useNotificationStore.getState().fetchAllBadges();
  });

  socket.on('disconnect', reason => {
    console.debug(`[WS] Desconectado: ${reason}`);
  });

  socket.on('connect_error', err => {
    console.warn(`[WS] Error de conexión: ${err.message}`);
  });

  socket.on('new_message', (payload: NewMessagePayload) => {
    if (isBadgeCount(payload?.unreadCount)) {
      useNotificationStore
        .getState()
        .setMessagesBadge(Math.trunc(payload.unreadCount));
    }
  });

  socket.on('notification_created', (payload: NewNotificationPayload) => {
    if (isBadgeCount(payload?.unreadCount)) {
      useNotificationStore
        .getState()
        .setNotificationsBadge(Math.trunc(payload.unreadCount));
    }
  });

  socket.on('badge_update', (payload: BadgeUpdatePayload) => {
    if (isBadgeCount(payload?.messages)) {
      useNotificationStore
        .getState()
        .setMessagesBadge(Math.trunc(payload.messages));
    }
    if (isBadgeCount(payload?.notifications)) {
      useNotificationStore
        .getState()
        .setNotificationsBadge(Math.trunc(payload.notifications));
    }
  });

  socket.on('academic_updated', (payload: unknown) => {
    if (isAcademicUpdate(payload)) {
      window.dispatchEvent(
        new CustomEvent('mw:academic-updated', { detail: payload })
      );
    }
  });
};

/**
 * useRealtimeNotifications
 *
 * Conecta al WebSocket /ws y mantiene los badges de mensajes y
 * notificaciones actualizados en tiempo real sin necesidad de polling.
 *
 * Eventos escuchados:
 *   - new_message          → incrementa badge de mensajes con el valor del servidor
 *   - notification_created → incrementa badge de notificaciones
 *   - badge_update         → sincroniza ambos badges (usado al marcar como leído)
 *
 * Se desconecta automáticamente al cerrar sesión o desmontar.
 */
export function useRealtimeNotifications() {
  const consumerRef = useRef(Symbol('realtime-notifications-consumer'));
  const token = useAuthStore(s => s.accessToken);

  useEffect(() => {
    if (!token) return;

    const consumer = consumerRef.current;
    realtimeConsumers.add(consumer);
    connectSharedSocket(token);

    return () => {
      realtimeConsumers.delete(consumer);
      if (realtimeConsumers.size === 0) disconnectSharedSocket();
    };
  }, [token]);
}
