import { UserRole } from '../users/entities/user.entity';

export const HERMES_READ_SCOPE = 'teacher_panel:read';
export const MWPANEL_PLATFORM = 'mwpanel';

export interface IntegrationPrincipal {
  id: string;
  sub: string;
  userId: string;
  email: string;
  role: UserRole.TEACHER;
  teacherId: string | null;
  authType: 'api_key';
  apiKeyId: string;
  apiKeyName: string;
  scopes: string[];
}

export const INTEGRATION_RESOURCES = [
  'tasks',
  'staff-tasks',
  'calendar-events',
  'schedule',
] as const;

export type IntegrationResourceName = (typeof INTEGRATION_RESOURCES)[number];
