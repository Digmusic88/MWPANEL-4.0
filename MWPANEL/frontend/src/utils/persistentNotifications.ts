export interface PersistentNotification {
  id: string;
  type: string;
  title: string;
  content: string;
  status: 'unread' | 'read' | 'dismissed';
  createdAt: string;
  relatedStudent?: unknown;
  actionUrl?: string | null;
}

export const isUnreadNotification = (notification: PersistentNotification): boolean =>
  notification.status === 'unread';

export const notificationPriority = (
  notification: PersistentNotification,
): 'low' | 'medium' | 'high' | 'critical' => {
  if (notification.type === 'attendance') return 'high';
  if (notification.type === 'reminder') return 'low';
  return 'medium';
};

export const toAlertSummary = (notifications: PersistentNotification[]) => {
  const notificationsByType = notifications.reduce<Record<string, number>>((summary, notification) => {
    summary[notification.type] = (summary[notification.type] ?? 0) + 1;
    return summary;
  }, {});

  return {
    totalAlerts: notifications.length,
    unviewedAlerts: notifications.filter(isUnreadNotification).length,
    criticalAlerts: 0,
    alertsByType: notificationsByType,
    alerts: notifications.map((notification) => ({
      id: notification.id,
      alertType: notification.type,
      priority: notificationPriority(notification),
      title: notification.title,
      description: notification.content,
      isViewed: !isUnreadNotification(notification),
      createdAt: notification.createdAt,
      student: notification.relatedStudent,
      metadata: notification.actionUrl ? { actionUrl: notification.actionUrl } : undefined,
    })),
  };
};
