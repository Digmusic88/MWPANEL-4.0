/**
 * @page: DuaDashboardPage
 * @module: DUA (Diseño Universal para el Aprendizaje)
 * @description: Página del dashboard DUA para profesores
 * @role: Teacher, Admin
 * @features: Vista general DUA, métricas, analytics
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Row,
  Col,
  Typography,
  Button,
  Dropdown,
  Card,
} from 'antd';
import {
  PlusOutlined,
  SettingOutlined,
  UserAddOutlined,
  FileTextOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import DuaDashboard from '../../components/dua/DuaDashboard';
import { useAuth } from '../../hooks/useAuth';
import { DuaPageHeader } from '../../components/dua/DuaPageHeader';
import { Page } from '@/components/ui';

const DuaDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedClassGroup, setSelectedClassGroup] = useState<string | undefined>();
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const base = isAdmin ? '/admin/dua' : '/teacher/dua';

  const quickActions = [
    {
      key: 'new-profile',
      icon: <UserAddOutlined />,
      label: 'Crear Perfil DUA',
      onClick: () => navigate(`${base}/profiles/new`),
    },
    {
      key: 'new-accommodation',
      icon: <PlusOutlined />,
      label: 'Nueva Acomodación',
      onClick: () => navigate(`${base}/accommodations/new`),
    },
    {
      key: 'templates',
      icon: <FileTextOutlined />,
      label: 'Plantillas',
      onClick: () => navigate(`${base}/templates`),
    },
    {
      key: 'students',
      icon: <TeamOutlined />,
      label: 'Estudiantes DUA',
      // dua/students no existe; "Estudiantes DUA" = gestionar perfiles
      onClick: () => navigate(`${base}/profiles`),
    },
  ];

  return (
    <Page>
      <DuaPageHeader
        title="Apoyo educativo (DUA)"
        subtitle="Perfiles, medidas de apoyo y seguimiento de su efectividad"
        actions={
          <>
            {!isAdmin && (
              <Dropdown.Button
                type="primary"
                icon={<PlusOutlined />}
                menu={{
                  items: quickActions,
                  onClick: ({ key }) => {
                    const action = quickActions.find(a => a.key === key);
                    action?.onClick();
                  },
                }}
              >
                Acciones Rápidas
              </Dropdown.Button>
            )}
            {!isAdmin && (
              <Button
                icon={<SettingOutlined />}
                onClick={() => navigate(`${base}/config`)}
              >
                Configuración
              </Button>
            )}
          </>
        }
      />

      {/* Quick Access Cards */}
      {!isAdmin && (
        <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
          {quickActions.map((action) => (
            <Col xs={12} sm={6} key={action.key}>
              <Card
                hoverable
                onClick={action.onClick}
                style={{
                  height: '100%',
                  cursor: 'pointer',
                  borderColor: 'var(--mw-border)',
                  boxShadow: 'var(--mw-shadow-sm)',
                }}
                styles={{ body: { display: 'flex', alignItems: 'center', gap: 12, padding: 16 } }}
              >
                <div style={{
                  width: 40,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: 8,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 18,
                  color: 'var(--mw-primary-dark)',
                  background: 'rgba(109, 159, 131, 0.14)',
                }}>
                  {action.icon}
                </div>
                <Typography.Text strong>{action.label}</Typography.Text>
              </Card>
            </Col>
          ))}
        </Row>
      )}

      {/* Main Dashboard */}
      <DuaDashboard
        classGroupId={selectedClassGroup}
        view={isAdmin ? 'admin' : 'teacher'}
      />
    </Page>
  );
};

export default DuaDashboardPage;
