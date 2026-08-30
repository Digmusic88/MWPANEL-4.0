import React, { useCallback, useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Avatar,
  Badge,
  Button,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  List,
  Popconfirm,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  BellOutlined,
  CheckOutlined,
  ClockCircleOutlined,
  DeleteOutlined,
  MailOutlined,
  SendOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/es';
import apiClient from '../../services/apiClient';
import { useResponsive } from '../../hooks/useResponsive';
import { useAuthStore } from '../../store/authStore';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { useUnreadGroupMessages } from '../../hooks/useUnreadGroupMessages';
import { useUnreadNotifications } from '../../hooks/useUnreadNotifications';
import { UserRole } from '../../types/user';

dayjs.extend(relativeTime);
dayjs.locale('es');

const { Text } = Typography;

interface DirectMessage {
  id: string;
  subject: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  isRead: boolean;
  createdAt: string;
  sender: { id: string; profile?: { firstName?: string; lastName?: string } };
}

interface PersistentNotification {
  id: string;
  type: string;
  title: string;
  content: string;
  status: 'unread' | 'read' | 'dismissed';
  createdAt: string;
  actionUrl?: string | null;
}

type ActivityItem =
  | { kind: 'message'; id: string; createdAt: string; unread: boolean; data: DirectMessage }
  | { kind: 'notification'; id: string; createdAt: string; unread: boolean; data: PersistentNotification }
  | { kind: 'group'; id: string; createdAt: string; unread: boolean; title: string; unreadCount: number };

const priorityColor = (priority: string) => ({
  urgent: '#c45d45', high: '#c77c3d', medium: '#b58a3a', low: '#579172',
}[priority] ?? '#6d9f83');

const priorityLabel = (priority: string) => ({
  urgent: 'Urgente', high: 'Alta', medium: 'Media', low: 'Normal',
}[priority] ?? priority);

const UnifiedActivityPanel: React.FC<{ onClose: () => void; roleBasePath: string }> = ({ onClose, roleBasePath }) => {
  const { user } = useAuthStore();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [notifications, setNotifications] = useState<PersistentNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const { unreadGroups, markGroupAsRead, refreshUnreadCount } = useUnreadGroupMessages(60000);

  const fetchActivity = useCallback(async () => {
    setLoading(true);
    const [messagesResult, notificationsResult] = await Promise.allSettled([
      apiClient.get('/communications/messages?limit=20&inboxOnly=true'),
      apiClient.get('/communications/notifications?limit=20'),
    ]);

    if (messagesResult.status === 'fulfilled') {
      const payload = messagesResult.value.data;
      const incoming = Array.isArray(payload) ? payload : (payload?.data ?? []);
      // Defensa adicional: una respuesta antigua nunca debe mostrar envíos propios.
      setMessages(incoming.filter((item: DirectMessage) => item.sender?.id !== user?.id));
    } else if ((messagesResult.reason as any)?.response?.status !== 401) {
      message.error('No se pudieron cargar los mensajes');
    }

    if (notificationsResult.status === 'fulfilled') {
      const payload = notificationsResult.value.data;
      setNotifications(Array.isArray(payload) ? payload : (payload?.data ?? []));
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { fetchActivity(); }, [fetchActivity]);

  const items = useMemo<ActivityItem[]>(() => {
    const merged: ActivityItem[] = [
      ...messages.map((data) => ({
        kind: 'message' as const, id: data.id, createdAt: data.createdAt, unread: !data.isRead, data,
      })),
      ...notifications.map((data) => ({
        kind: 'notification' as const, id: data.id, createdAt: data.createdAt,
        unread: data.status === 'unread', data,
      })),
      ...unreadGroups.map((group, index) => ({
        kind: 'group' as const, id: group.groupId,
        createdAt: new Date(Date.now() - index).toISOString(), unread: true,
        title: group.groupTitle, unreadCount: group.unreadCount,
      })),
    ];
    return merged.sort((a, b) => dayjs(b.createdAt).valueOf() - dayjs(a.createdAt).valueOf());
  }, [messages, notifications, unreadGroups]);

  const unreadTotal = items.reduce((total, item) =>
    total + (item.kind === 'group' ? item.unreadCount : Number(item.unread)), 0);

  const markMessageRead = async (id: string) => {
    setMessages((current) => current.map((item) => item.id === id ? { ...item, isRead: true } : item));
    await apiClient.patch(`/communications/messages/${id}`, { status: 'read' });
  };

  const markNotificationRead = async (id: string) => {
    setNotifications((current) => current.map((item) => item.id === id ? { ...item, status: 'read' } : item));
    await apiClient.patch(`/communications/notifications/${id}`, { status: 'read' });
  };

  const deleteItem = async (item: ActivityItem) => {
    if (item.kind === 'message') {
      setMessages((current) => current.filter((entry) => entry.id !== item.id));
      await apiClient.delete(`/communications/messages/${item.id}`);
    } else if (item.kind === 'notification') {
      setNotifications((current) => current.filter((entry) => entry.id !== item.id));
      await apiClient.delete(`/communications/notifications/${item.id}`);
    }
    message.success('Elemento eliminado');
    fetchActivity();
  };

  const markAllRead = async () => {
    await Promise.all([
      apiClient.post('/communications/messages/mark-all-read'),
      apiClient.post('/communications/notifications/mark-all-read'),
      ...unreadGroups.map((group) => markGroupAsRead(group.groupId)),
    ]);
    message.success('Toda la actividad se ha marcado como leída');
    refreshUnreadCount();
    fetchActivity();
  };

  const openItem = async (item: ActivityItem) => {
    if (item.kind === 'message') {
      if (item.unread) await markMessageRead(item.id);
      window.location.href = `${roleBasePath}/messages?messageId=${item.id}`;
    } else if (item.kind === 'notification') {
      if (item.unread) await markNotificationRead(item.id);
      window.location.href = item.data.actionUrl || `${roleBasePath}/notifications`;
    } else {
      await markGroupAsRead(item.id);
      window.location.href = `${roleBasePath}/group-chats?groupId=${item.id}`;
    }
    onClose();
  };

  return (
    <div>
      <div style={{ padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text type="secondary" style={{ fontSize: 12 }}>{items.length} elementos · {unreadTotal} pendientes</Text>
        {unreadTotal > 0 && (
          <Button type="link" size="small" icon={<CheckOutlined />} onClick={markAllRead} style={{ padding: 0, fontSize: 12 }}>
            Marcar todo leído
          </Button>
        )}
      </div>

      <div style={{ maxHeight: 430, overflowY: 'auto' }}>
        {loading ? (
          <div style={{ padding: 32, textAlign: 'center' }}><Spin size="small" /></div>
        ) : items.length === 0 ? (
          <div style={{ padding: 28 }}><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No hay actividad reciente" /></div>
        ) : (
          <List size="small" dataSource={items} renderItem={(item) => {
            const isMessage = item.kind === 'message';
            const isGroup = item.kind === 'group';
            const title = isMessage ? item.data.subject : isGroup ? item.title : item.data.title;
            const description = isMessage
              ? DOMPurify.sanitize(item.data.content?.replace(/<[^>]*>/g, '').substring(0, 120) ?? '')
              : isGroup ? `${item.unreadCount} mensajes nuevos` : item.data.content;
            const sender = isMessage
              ? `${item.data.sender?.profile?.firstName ?? ''} ${item.data.sender?.profile?.lastName ?? ''}`.trim()
              : '';

            return (
              <List.Item
                onClick={() => openItem(item)}
                style={{
                  padding: '10px 16px', cursor: 'pointer', alignItems: 'flex-start',
                  background: item.unread ? '#f4f8f5' : '#fff',
                  borderLeft: `3px solid ${item.unread ? '#579172' : '#edf0ed'}`,
                  borderBottom: '1px solid #f0f2f0',
                }}
                actions={item.kind !== 'group' ? [
                  <Popconfirm
                    key="delete"
                    title="¿Eliminar este elemento?"
                    okText="Eliminar"
                    cancelText="Cancelar"
                    onConfirm={(event) => { event?.stopPropagation(); deleteItem(item); }}
                    onCancel={(event) => event?.stopPropagation()}
                  >
                    <Button
                      type="text" size="small" danger aria-label="Eliminar"
                      icon={<DeleteOutlined />}
                      onClick={(event) => event.stopPropagation()}
                    />
                  </Popconfirm>,
                ] : undefined}
              >
                <List.Item.Meta
                  avatar={<Avatar size={30} style={{ background: isGroup ? '#8067a8' : isMessage ? '#579172' : '#c77c3d' }}
                    icon={isGroup ? <TeamOutlined /> : isMessage ? <MailOutlined /> : <BellOutlined />} />}
                  title={(
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <Text strong={item.unread} ellipsis style={{ maxWidth: 245, fontSize: 13 }}>{title}</Text>
                      {item.unread && <Badge status="processing" color="#579172" />}
                      {isMessage && <Tag color={priorityColor(item.data.priority)} style={{ margin: 0, fontSize: 10 }}>{priorityLabel(item.data.priority)}</Tag>}
                    </div>
                  )}
                  description={(
                    <div>
                      <Text type="secondary" style={{ fontSize: 11 }} ellipsis>{description}</Text>
                      <div style={{ display: 'flex', gap: 9, marginTop: 3 }}>
                        {sender && <Text type="secondary" style={{ fontSize: 10 }}><UserOutlined /> {sender}</Text>}
                        <Text type="secondary" style={{ fontSize: 10 }}><ClockCircleOutlined /> {isGroup ? 'Pendiente' : dayjs(item.createdAt).fromNow()}</Text>
                      </div>
                    </div>
                  )}
                />
              </List.Item>
            );
          }} />
        )}
      </div>

      {items.length > 0 && (
        <>
          <Divider style={{ margin: 0 }} />
          <div style={{ padding: '9px 16px', textAlign: 'center' }}>
            <Button type="link" size="small" icon={<SendOutlined />} onClick={() => { window.location.href = `${roleBasePath}/messages`; onClose(); }}>
              Abrir comunicaciones
            </Button>
          </div>
        </>
      )}
    </div>
  );
};

interface ActivityCenterProps {
  size?: 'small' | 'default' | 'large';
  className?: string;
}

const ActivityCenter: React.FC<ActivityCenterProps> = ({ size = 'default', className = '' }) => {
  const [open, setOpen] = useState(false);
  const { user } = useAuthStore();
  const { isMobile } = useResponsive();
  const { unreadCount: directUnread } = useUnreadMessages();
  const { unreadCount: groupUnread } = useUnreadGroupMessages(60000);
  const { unreadCount: notificationUnread } = useUnreadNotifications(user);

  const totalBadge = [directUnread, groupUnread, notificationUnread]
    .reduce((total, value) => total + (typeof value === 'number' ? value : 0), 0);
  const roleBasePath = user?.role === UserRole.ADMIN ? '/admin'
    : user?.role === UserRole.TEACHER ? '/teacher'
    : user?.role === UserRole.STUDENT ? '/student'
    : user?.role === UserRole.FAMILY ? '/family' : '';

  const panelContent = (
    <>
      <div style={{ padding: '13px 16px 9px', borderBottom: '1px solid #edf0ed' }}>
        <Text strong style={{ fontSize: 15 }}>Actividad</Text>
        <div><Text type="secondary" style={{ fontSize: 11 }}>Mensajes y notificaciones en un único lugar</Text></div>
      </div>
      <UnifiedActivityPanel onClose={() => setOpen(false)} roleBasePath={roleBasePath} />
    </>
  );

  const trigger = (
    <Button
      type="text" shape="circle" size={size} onClick={() => setOpen(true)}
      aria-label="Abrir actividad"
      style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: size === 'small' ? 32 : 40, height: size === 'small' ? 32 : 40, color: '#4f675b' }}
    >
      <BellOutlined style={{ fontSize: size === 'small' ? 16 : 18 }} />
      {totalBadge > 0 && (
        <span style={{ position: 'absolute', top: 2, right: 1, minWidth: 18, height: 18, padding: '0 3px',
          borderRadius: 9, border: '2px solid #fff', background: '#c45d45', color: '#fff', fontSize: 9,
          fontWeight: 700, lineHeight: '14px', textAlign: 'center' }}>
          {totalBadge > 99 ? '99+' : totalBadge}
        </span>
      )}
    </Button>
  );

  return (
    <div className={className} style={{ position: 'relative', display: 'inline-block' }}>
      {isMobile ? (
        <>
          {trigger}
          <Drawer title="Actividad" placement="bottom" height="78vh" open={open} onClose={() => setOpen(false)}
            styles={{ body: { padding: 0, overflow: 'hidden' } }}>
            {panelContent}
          </Drawer>
        </>
      ) : (
        <Dropdown trigger={['click']} placement="bottomRight" open={open} onOpenChange={setOpen}
          dropdownRender={() => (
            <div style={{ width: 470, maxWidth: 'calc(100vw - 24px)', background: '#fff', borderRadius: 12,
              boxShadow: '0 18px 48px rgba(28,45,36,.18)', overflow: 'hidden', border: '1px solid #e6ebe7' }}>
              {panelContent}
            </div>
          )}>
          {trigger}
        </Dropdown>
      )}
    </div>
  );
};

export default ActivityCenter;
