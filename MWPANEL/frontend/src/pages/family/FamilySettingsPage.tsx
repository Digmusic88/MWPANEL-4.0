import React, { useState, useEffect } from 'react';
import {
  Form,
  Input,
  Button,
  message,
  Typography,
  Space,
  Divider,
  Alert,
  Switch,
  Select,
  Tabs,
  Row,
  Col,
  Checkbox,
  List,
  Avatar,
  Tag,
} from 'antd';
import {
  LockOutlined,
  EyeInvisibleOutlined,
  EyeTwoTone,
  InfoCircleOutlined,
  SettingOutlined,
  BellOutlined,
  MessageOutlined,
  UserOutlined,
  ContactsOutlined,
  SafetyCertificateOutlined,
  HeartOutlined,
  PhoneOutlined,
  MailOutlined,
  HomeOutlined,
} from '@ant-design/icons';
import apiClient from '@services/apiClient';
import { Page, PageHeader, DataTable, SectionCard } from '@/components/ui';

const { Text } = Typography;
const { Option } = Select;
const { TextArea } = Input;

interface ChangePasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface NotificationSettings {
  enableEmailNotifications: boolean;
  grades: boolean;
  attendance: boolean;
  assignments: boolean;
  events: boolean;
  digestFrequency: 'immediate' | 'daily' | 'weekly';
}

interface CommunicationPreferences {
  preferredMethod: 'email' | 'sms' | 'app' | 'phone';
  allowTeacherDirectContact: boolean;
  allowAdminContact: boolean;
  receiveNewsletters: boolean;
  receiveEventInvitations: boolean;
  language: 'es' | 'en' | 'ca';
}

interface ChildPermissions {
  studentId: string;
  studentName: string;
  permissions: {
    viewGrades: boolean;
    viewAttendance: boolean;
    viewAssignments: boolean;
    receiveNotifications: boolean;
    allowTeacherContact: boolean;
    shareAcademicInfo: boolean;
  };
}

interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
  alternativePhone?: string;
  email?: string;
  address?: string;
  isAuthorizedPickup: boolean;
  notes?: string;
}

interface PrivacySettings {
  shareContactWithOtherParents: boolean;
  allowPhotoSharing: boolean;
  allowDataForResearch: boolean;
  marketingCommunications: boolean;
  thirdPartySharing: boolean;
}

// ==================== MAPEO Notificaciones (frontend) <-> Backend real ====================
// Backend real: GET/PUT /families/notifications/preferences
// (family-notification-preferences.controller.ts / .entity.ts)
//
// El formulario de esta página usa categorías simples (grades/attendance/assignments/events)
// y una frecuencia única (digestFrequency). El backend usa un array `enabledAlertTypes`
// (AlertType[]) y 3 booleanos independientes (immediateAlerts/dailySummary/weeklySummary)
// que en el backend NO son mutuamente excluyentes. Este mapeo es "best-effort": al guardar,
// se fuerza exactamente un modo de frecuencia activo, pudiendo sobrescribir combinaciones
// previas más finas que tuviera la familia.
const ALERT_TYPE_GROUPS = {
  grades: ['low_subject_grade', 'low_task_grade'],
  attendance: ['unjustified_absence', 'student_absent', 'student_late', 'pattern_absences', 'pattern_tardiness'],
  assignments: ['pending_tasks', 'homework_not_done', 'homework_partial'],
  events: ['upcoming_exam'],
} as const;

function mapPreferencesToNotificationForm(
  prefs: any,
  currentDefaults: NotificationSettings,
): NotificationSettings {
  const enabledTypes: string[] = Array.isArray(prefs?.enabledAlertTypes) ? prefs.enabledAlertTypes : [];
  const hasAny = (types: readonly string[]) => types.some((t) => enabledTypes.includes(t));

  let digestFrequency: NotificationSettings['digestFrequency'] = currentDefaults.digestFrequency;
  if (prefs?.immediateAlerts) digestFrequency = 'immediate';
  else if (prefs?.dailySummary) digestFrequency = 'daily';
  else if (prefs?.weeklySummary) digestFrequency = 'weekly';

  return {
    ...currentDefaults,
    enableEmailNotifications: typeof prefs?.isActive === 'boolean' ? prefs.isActive : currentDefaults.enableEmailNotifications,
    grades: hasAny(ALERT_TYPE_GROUPS.grades),
    attendance: hasAny(ALERT_TYPE_GROUPS.attendance),
    assignments: hasAny(ALERT_TYPE_GROUPS.assignments),
    events: hasAny(ALERT_TYPE_GROUPS.events),
    digestFrequency,
  };
}

function mapNotificationFormToAlertTypes(values: NotificationSettings): string[] {
  const types: string[] = [];
  if (values.grades) types.push(...ALERT_TYPE_GROUPS.grades);
  if (values.attendance) types.push(...ALERT_TYPE_GROUPS.attendance);
  if (values.assignments) types.push(...ALERT_TYPE_GROUPS.assignments);
  if (values.events) types.push(...ALERT_TYPE_GROUPS.events);
  return types;
}

function mapDigestFrequencyToFlags(freq: NotificationSettings['digestFrequency']) {
  return {
    immediateAlerts: freq === 'immediate',
    dailySummary: freq === 'daily',
    weeklySummary: freq === 'weekly',
  };
}

const FamilySettingsPage: React.FC = () => {
  const [passwordForm] = Form.useForm();
  const [notificationForm] = Form.useForm();
  const [communicationForm] = Form.useForm();
  const [emergencyForm] = Form.useForm();
  const [privacyForm] = Form.useForm();
  
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [children, setChildren] = useState<ChildPermissions[]>([]);
  
  const [notifications, setNotifications] = useState<NotificationSettings>({
    enableEmailNotifications: true,
    grades: true,
    attendance: true,
    assignments: true,
    events: true,
    digestFrequency: 'daily',
  });

  const [communication, setCommunication] = useState<CommunicationPreferences>({
    preferredMethod: 'email',
    allowTeacherDirectContact: true,
    allowAdminContact: true,
    receiveNewsletters: true,
    receiveEventInvitations: true,
    language: 'es',
  });

  const [emergencyContact, setEmergencyContact] = useState<EmergencyContact>({
    name: '',
    relationship: '',
    phone: '',
    isAuthorizedPickup: false,
  });

  const [privacy, setPrivacy] = useState<PrivacySettings>({
    shareContactWithOtherParents: false,
    allowPhotoSharing: true,
    allowDataForResearch: false,
    marketingCommunications: false,
    thirdPartySharing: false,
  });

  useEffect(() => {
    loadSettings();
    loadNotificationSettings();
  }, []);

  // Carga real desde el backend: GET /families/me/settings (comunicación,
  // contacto de emergencia, privacidad y permisos por hijo) + GET
  // /families/my-children (lista de hijos, para poder mapear permisos por
  // studentId). Se cargan juntos porque los permisos por hijo dependen de
  // ambas respuestas.
  const loadSettings = async () => {
    try {
      const [settingsRes, childrenRes] = await Promise.all([
        apiClient.get('/families/me/settings'),
        apiClient.get('/families/my-children'),
      ]);
      const settings = settingsRes.data || {};

      const mergedCommunication: CommunicationPreferences = { ...communication, ...(settings.communication || {}) };
      setCommunication(mergedCommunication);
      communicationForm.setFieldsValue(mergedCommunication);

      const mergedEmergency: EmergencyContact = { ...emergencyContact, ...(settings.emergencyContact || {}) };
      setEmergencyContact(mergedEmergency);
      emergencyForm.setFieldsValue(mergedEmergency);

      const mergedPrivacy: PrivacySettings = { ...privacy, ...(settings.privacy || {}) };
      setPrivacy(mergedPrivacy);
      privacyForm.setFieldsValue(mergedPrivacy);

      const childPermissionsData: Record<string, any> = settings.childPermissions || {};
      const childrenData = childrenRes.data || [];
      const defaultPermissions = {
        viewGrades: true,
        viewAttendance: true,
        viewAssignments: true,
        receiveNotifications: true,
        allowTeacherContact: true,
        shareAcademicInfo: true,
      };
      const mappedChildren: ChildPermissions[] = childrenData.map((child: any) => ({
        studentId: child.id,
        studentName: `${child.user?.profile?.firstName || ''} ${child.user?.profile?.lastName || ''}`.trim(),
        permissions: { ...defaultPermissions, ...(childPermissionsData[child.id] || {}) },
      }));
      setChildren(mappedChildren);
    } catch (error: any) {
      console.error('Error loading family settings:', error);
    }
  };

  const loadNotificationSettings = async () => {
    try {
      const response = await apiClient.get('/families/notifications/preferences');
      const mapped = mapPreferencesToNotificationForm(response.data, notifications);
      setNotifications(mapped);
      notificationForm.setFieldsValue(mapped);
    } catch (error: any) {
      console.error('Error loading notification preferences:', error);
      // Si falla la carga, se mantienen los valores por defecto en el formulario
      notificationForm.setFieldsValue(notifications);
    }
  };

  const handleChangePassword = async (values: ChangePasswordForm) => {
    try {
      setPasswordLoading(true);
      
      await apiClient.patch('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      
      message.success('Contraseña cambiada exitosamente');
      passwordForm.resetFields();
    } catch (error: any) {
      console.error('Error changing password:', error);
      message.error(error.response?.data?.message || 'Error al cambiar la contraseña');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleSaveNotifications = async (values: NotificationSettings) => {
    try {
      // 1. Leer preferencias actuales para no pisar (read-modify-write) los campos que
      //    este formulario no expone (límites, horas de silencio, idioma, CC, etc.)
      const { data: currentPrefs } = await apiClient.get('/families/notifications/preferences');

      const { immediateAlerts, dailySummary, weeklySummary } = mapDigestFrequencyToFlags(values.digestFrequency);

      // 2. Combinar: lo gestionado por este formulario + todo lo demás intacto
      const payload = {
        immediateAlerts,
        dailySummary,
        weeklySummary,
        enabledAlertTypes: mapNotificationFormToAlertTypes(values),
        maxEmailsPerDay: currentPrefs.maxEmailsPerDay,
        maxImmediateAlertsPerHour: currentPrefs.maxImmediateAlertsPerHour,
        quietHoursStart: currentPrefs.quietHoursStart,
        quietHoursEnd: currentPrefs.quietHoursEnd,
        respectQuietHours: currentPrefs.respectQuietHours,
        dailySummaryTime: currentPrefs.dailySummaryTime,
        weeklySummaryDay: currentPrefs.weeklySummaryDay,
        weeklySummaryTime: currentPrefs.weeklySummaryTime,
        language: currentPrefs.language,
        emailFormat: currentPrefs.emailFormat,
        onlyCriticalImmediate: currentPrefs.onlyCriticalImmediate,
        includeLowPriorityInSummary: currentPrefs.includeLowPriorityInSummary,
        digestMode: currentPrefs.digestMode,
        digestIntervalMinutes: currentPrefs.digestIntervalMinutes,
        sendResolutionNotifications: currentPrefs.sendResolutionNotifications,
        additionalEmails: currentPrefs.additionalEmails,
        customSettings: currentPrefs.customSettings,
      };

      await apiClient.put('/families/notifications/preferences', payload);

      // 3. El interruptor maestro (isActive) no forma parte del DTO de PUT: se gestiona
      //    con los endpoints dedicados de activar/desactivar.
      if (values.enableEmailNotifications !== currentPrefs.isActive) {
        if (values.enableEmailNotifications) {
          await apiClient.post('/families/notifications/enable');
        } else {
          await apiClient.post('/families/notifications/disable-temporarily', {
            disableUntil: '2099-12-31T23:59:59.000Z',
            reason: 'Desactivado desde Configuración > Notificaciones',
          });
        }
      }

      setNotifications(values);
      message.success('Preferencias de notificaciones guardadas');
    } catch (error: any) {
      console.error('Error saving notification settings:', error);
      message.error('Error al guardar las preferencias de notificaciones');
    }
  };

  // Comunicación, contacto de emergencia, permisos por hijo y privacidad ya
  // tienen backend real: PATCH /families/me/settings hace merge parcial por
  // sección (communication / emergencyContact / privacy / childPermissions),
  // preservando el resto de secciones ya guardadas.
  const handleSaveCommunication = async (values: any) => {
    try {
      const { data } = await apiClient.patch('/families/me/settings', { communication: values });
      const merged = data?.communication || values;
      setCommunication(merged);
      communicationForm.setFieldsValue(merged);
      message.success('Preferencias de comunicación guardadas');
    } catch (error: any) {
      console.error('Error saving communication settings:', error);
      message.error(error.response?.data?.message || 'Error al guardar las preferencias de comunicación');
    }
  };

  const handleSaveEmergencyContact = async (values: any) => {
    try {
      const { data } = await apiClient.patch('/families/me/settings', { emergencyContact: values });
      const merged = data?.emergencyContact || values;
      setEmergencyContact(merged);
      emergencyForm.setFieldsValue(merged);
      message.success('Contacto de emergencia guardado');
    } catch (error: any) {
      console.error('Error saving emergency contact:', error);
      message.error(error.response?.data?.message || 'Error al guardar el contacto de emergencia');
    }
  };

  const handleSavePrivacy = async (values: any) => {
    try {
      const { data } = await apiClient.patch('/families/me/settings', { privacy: values });
      const merged = data?.privacy || values;
      setPrivacy(merged);
      privacyForm.setFieldsValue(merged);
      message.success('Configuración de privacidad guardada');
    } catch (error: any) {
      console.error('Error saving privacy settings:', error);
      message.error(error.response?.data?.message || 'Error al guardar la configuración de privacidad');
    }
  };

  const handleChildPermissionsChange = async (studentId: string, permissions: any) => {
    // Actualización optimista para que el Switch responda al instante.
    setChildren(prev => prev.map(child =>
      child.studentId === studentId
        ? { ...child, permissions }
        : child
    ));
    try {
      const { data } = await apiClient.patch('/families/me/settings', {
        childPermissions: { [studentId]: permissions },
      });
      const savedPermissions = data?.childPermissions?.[studentId] || permissions;
      setChildren(prev => prev.map(child =>
        child.studentId === studentId
          ? { ...child, permissions: savedPermissions }
          : child
      ));
      message.success('Permisos actualizados');
    } catch (error: any) {
      console.error('Error saving child permissions:', error);
      message.error(error.response?.data?.message || 'Error al guardar los permisos del estudiante');
      // Revertimos recargando desde el servidor para no dejar el switch en un
      // estado que en realidad no se persistió.
      loadSettings();
    }
  };

  const validatePassword = (_: any, value: string) => {
    if (!value) {
      return Promise.reject(new Error('La nueva contraseña es obligatoria'));
    }

    const hasLowerCase = /[a-z]/.test(value);
    const hasUpperCase = /[A-Z]/.test(value);
    const hasNumbers = /\d/.test(value);
    const hasSpecialChar = /[@$!%*?&]/.test(value);
    const hasMinLength = value.length >= 8;

    if (!hasMinLength) return Promise.reject(new Error('La contraseña debe tener al menos 8 caracteres'));
    if (!hasLowerCase) return Promise.reject(new Error('La contraseña debe contener al menos una letra minúscula'));
    if (!hasUpperCase) return Promise.reject(new Error('La contraseña debe contener al menos una letra mayúscula'));
    if (!hasNumbers) return Promise.reject(new Error('La contraseña debe contener al menos un número'));
    if (!hasSpecialChar) return Promise.reject(new Error('La contraseña debe contener al menos un carácter especial (@$!%*?&)'));

    return Promise.resolve();
  };

  const validateConfirmPassword = (_: any, value: string) => {
    if (!value) {
      return Promise.reject(new Error('Confirma tu nueva contraseña'));
    }
    const newPassword = passwordForm.getFieldValue('newPassword');
    if (value !== newPassword) {
      return Promise.reject(new Error('Las contraseñas no coinciden'));
    }
    return Promise.resolve();
  };

  const childPermissionsColumns = [
    {
      title: 'Estudiante',
      key: 'student',
      render: (child: ChildPermissions) => (
        <Space>
          <Avatar icon={<UserOutlined />} style={{ backgroundColor: '#1890ff' }} />
          <Text strong>{child.studentName}</Text>
        </Space>
      ),
    },
    {
      title: 'Ver Calificaciones',
      key: 'viewGrades',
      render: (child: ChildPermissions) => (
        <Switch
          checked={child.permissions.viewGrades}
          onChange={(checked) => handleChildPermissionsChange(child.studentId, { ...child.permissions, viewGrades: checked })}
        />
      ),
    },
    {
      title: 'Ver Asistencia',
      key: 'viewAttendance',
      render: (child: ChildPermissions) => (
        <Switch
          checked={child.permissions.viewAttendance}
          onChange={(checked) => handleChildPermissionsChange(child.studentId, { ...child.permissions, viewAttendance: checked })}
        />
      ),
    },
    {
      title: 'Ver Tareas',
      key: 'viewAssignments',
      render: (child: ChildPermissions) => (
        <Switch
          checked={child.permissions.viewAssignments}
          onChange={(checked) => handleChildPermissionsChange(child.studentId, { ...child.permissions, viewAssignments: checked })}
        />
      ),
    },
    {
      title: 'Notificaciones',
      key: 'receiveNotifications',
      render: (child: ChildPermissions) => (
        <Switch
          checked={child.permissions.receiveNotifications}
          onChange={(checked) => handleChildPermissionsChange(child.studentId, { ...child.permissions, receiveNotifications: checked })}
        />
      ),
    },
  ];

  const tabItems = [
    {
      key: 'security',
      label: (
        <span>
          <LockOutlined />
          Seguridad
        </span>
      ),
      children: (
        <SectionCard title="Cambiar Contraseña">
          <Alert
            message="Requisitos de contraseña"
            description={
              <ul style={{ margin: '8px 0', paddingLeft: '20px' }}>
                <li>Al menos 8 caracteres</li>
                <li>Al menos una letra minúscula</li>
                <li>Al menos una letra mayúscula</li>
                <li>Al menos un número</li>
                <li>Al menos un carácter especial (@$!%*?&)</li>
              </ul>
            }
            type="info"
            icon={<InfoCircleOutlined />}
            style={{ marginBottom: 24 }}
          />

          <Form
            form={passwordForm}
            layout="vertical"
            onFinish={handleChangePassword}
            autoComplete="off"
          >
            <Form.Item
              name="currentPassword"
              label="Contraseña Actual"
              rules={[{ required: true, message: 'Por favor ingresa tu contraseña actual' }]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="Ingresa tu contraseña actual"
                iconRender={(visible) => visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />}
              />
            </Form.Item>

            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="newPassword"
                  label="Nueva Contraseña"
                  rules={[{ validator: validatePassword }]}
                >
                  <Input.Password
                    prefix={<LockOutlined />}
                    placeholder="Ingresa tu nueva contraseña"
                    iconRender={(visible) => visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />}
                  />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="confirmPassword"
                  label="Confirmar Nueva Contraseña"
                  rules={[{ validator: validateConfirmPassword }]}
                >
                  <Input.Password
                    prefix={<LockOutlined />}
                    placeholder="Confirma tu nueva contraseña"
                    iconRender={(visible) => visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                loading={passwordLoading}
                size="large"
              >
                Cambiar Contraseña
              </Button>
            </Form.Item>
          </Form>
        </SectionCard>
      ),
    },
    {
      key: 'notifications',
      label: (
        <span>
          <BellOutlined />
          Notificaciones
        </span>
      ),
      children: (
        <SectionCard title="Configuración de Notificaciones">
          <Form
            form={notificationForm}
            layout="vertical"
            onFinish={handleSaveNotifications}
            initialValues={notifications}
          >
            <Row gutter={16}>
              <Col span={24}>
                <Divider orientation="left">Métodos de Notificación</Divider>
                <Form.Item name="enableEmailNotifications" valuePropName="checked">
                  <Checkbox>Notificaciones por email</Checkbox>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col span={24}>
                <Divider orientation="left">Tipos de Notificaciones</Divider>
                <Row gutter={16}>
                  <Col span={12}>
                    <Form.Item name="grades" valuePropName="checked">
                      <Checkbox>Nuevas calificaciones</Checkbox>
                    </Form.Item>
                    <Form.Item name="attendance" valuePropName="checked">
                      <Checkbox>Asistencia y faltas</Checkbox>
                    </Form.Item>
                    <Form.Item name="assignments" valuePropName="checked">
                      <Checkbox>Tareas y deberes</Checkbox>
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item name="events" valuePropName="checked">
                      <Checkbox>Eventos y actividades</Checkbox>
                    </Form.Item>
                  </Col>
                </Row>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col span={24}>
                <Form.Item name="digestFrequency" label="Frecuencia de resumen">
                  <Select>
                    <Option value="immediate">Inmediato</Option>
                    <Option value="daily">Resumen diario</Option>
                    <Option value="weekly">Resumen semanal</Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>

            <Form.Item>
              <Button type="primary" htmlType="submit" size="large">
                Guardar Preferencias de Notificación
              </Button>
            </Form.Item>
          </Form>
        </SectionCard>
      ),
    },
    {
      key: 'communication',
      label: (
        <span>
          <MessageOutlined />
          Comunicación
        </span>
      ),
      children: (
        <SectionCard title="Preferencias de Comunicación">
          <Form
            form={communicationForm}
            layout="vertical"
            onFinish={handleSaveCommunication}
            initialValues={communication}
          >
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="preferredMethod" label="Método preferido de comunicación">
                  <Select>
                    <Option value="email">Email</Option>
                    <Option value="sms">SMS</Option>
                    <Option value="app">Aplicación</Option>
                    <Option value="phone">Teléfono</Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="language" label="Idioma">
                  <Select>
                    <Option value="es">Español</Option>
                    <Option value="en">English</Option>
                    <Option value="ca">Català</Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>

            <Divider orientation="left">Permisos de Contacto</Divider>
            <Form.Item name="allowTeacherDirectContact" valuePropName="checked">
              <Checkbox>Permitir contacto directo de profesores</Checkbox>
            </Form.Item>
            <Form.Item name="allowAdminContact" valuePropName="checked">
              <Checkbox>Permitir contacto de administración</Checkbox>
            </Form.Item>
            <Form.Item name="receiveNewsletters" valuePropName="checked">
              <Checkbox>Recibir boletines informativos</Checkbox>
            </Form.Item>
            <Form.Item name="receiveEventInvitations" valuePropName="checked">
              <Checkbox>Recibir invitaciones a eventos</Checkbox>
            </Form.Item>

            <Form.Item>
              <Button type="primary" htmlType="submit" size="large">
                Guardar Preferencias de Comunicación
              </Button>
            </Form.Item>
          </Form>
        </SectionCard>
      ),
    },
    {
      key: 'children',
      label: (
        <span>
          <UserOutlined />
          Permisos por Hijo
        </span>
      ),
      children: (
        <SectionCard title="Configuración de Permisos por Estudiante">
          <Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>
            Los cambios se guardan automáticamente al activar o desactivar cada permiso.
          </Text>

          <DataTable
            dataSource={children}
            columns={childPermissionsColumns}
            rowKey="studentId"
            pagination={false}
            locale={{ emptyText: 'No hay estudiantes vinculados' }}
          />
        </SectionCard>
      ),
    },
    {
      key: 'emergency',
      label: (
        <span>
          <ContactsOutlined />
          Contacto Emergencia
        </span>
      ),
      children: (
        <SectionCard title="Contacto de Emergencia">
          <Form
            form={emergencyForm}
            layout="vertical"
            onFinish={handleSaveEmergencyContact}
            initialValues={emergencyContact}
          >
            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="name"
                  label="Nombre completo"
                  rules={[{ required: true, message: 'El nombre es obligatorio' }]}
                >
                  <Input prefix={<UserOutlined />} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="relationship"
                  label="Relación"
                  rules={[{ required: true, message: 'La relación es obligatoria' }]}
                >
                  <Select>
                    <Option value="padre">Padre</Option>
                    <Option value="madre">Madre</Option>
                    <Option value="abuelo">Abuelo/a</Option>
                    <Option value="tio">Tío/a</Option>
                    <Option value="hermano">Hermano/a mayor</Option>
                    <Option value="tutor">Tutor legal</Option>
                    <Option value="otro">Otro</Option>
                  </Select>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col span={12}>
                <Form.Item
                  name="phone"
                  label="Teléfono principal"
                  rules={[{ required: true, message: 'El teléfono es obligatorio' }]}
                >
                  <Input prefix={<PhoneOutlined />} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="alternativePhone" label="Teléfono alternativo">
                  <Input prefix={<PhoneOutlined />} />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col span={12}>
                <Form.Item name="email" label="Email">
                  <Input prefix={<MailOutlined />} type="email" />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="isAuthorizedPickup" valuePropName="checked">
                  <Checkbox>Autorizado para recoger estudiante</Checkbox>
                </Form.Item>
              </Col>
            </Row>

            <Form.Item name="address" label="Dirección">
              <Input prefix={<HomeOutlined />} />
            </Form.Item>

            <Form.Item name="notes" label="Notas adicionales">
              <TextArea rows={3} placeholder="Información adicional importante..." />
            </Form.Item>

            <Form.Item>
              <Button type="primary" htmlType="submit" size="large">
                Guardar Contacto de Emergencia
              </Button>
            </Form.Item>
          </Form>
        </SectionCard>
      ),
    },
    {
      key: 'privacy',
      label: (
        <span>
          <SafetyCertificateOutlined />
          Privacidad
        </span>
      ),
      children: (
        <SectionCard title="Configuración de Privacidad">
          <Form
            form={privacyForm}
            layout="vertical"
            onFinish={handleSavePrivacy}
            initialValues={privacy}
          >
            <Divider orientation="left">Compartir Información</Divider>
            <Form.Item name="shareContactWithOtherParents" valuePropName="checked">
              <Checkbox>Compartir información de contacto con otros padres del centro</Checkbox>
            </Form.Item>
            <Form.Item name="allowPhotoSharing" valuePropName="checked">
              <Checkbox>Permitir que el centro comparta fotos de actividades</Checkbox>
            </Form.Item>

            <Divider orientation="left">Uso de Datos</Divider>
            <Form.Item name="allowDataForResearch" valuePropName="checked">
              <Checkbox>Permitir el uso de datos anónimos para investigación educativa</Checkbox>
            </Form.Item>
            <Form.Item name="marketingCommunications" valuePropName="checked">
              <Checkbox>Recibir comunicaciones de marketing de partners educativos</Checkbox>
            </Form.Item>
            <Form.Item name="thirdPartySharing" valuePropName="checked">
              <Checkbox>Permitir compartir datos con proveedores de servicios educativos</Checkbox>
            </Form.Item>

            <Form.Item>
              <Button type="primary" htmlType="submit" size="large">
                Guardar Configuración de Privacidad
              </Button>
            </Form.Item>
          </Form>
        </SectionCard>
      ),
    },
  ];

  return (
    <Page maxWidth={900}>
      <div className="family-settings-page">
        <PageHeader
          title="Configuración Familiar"
          subtitle="Gestiona las preferencias de comunicación y privacidad de tu familia"
          icon={<HeartOutlined />}
        />
        <Tabs
          defaultActiveKey="security"
          size="large"
          items={tabItems}
        />
      </div>
    </Page>
  );
};

export default FamilySettingsPage;
