/**
 * @archivo: CompetenciesManagementPage.tsx
 * @módulo: Admin Pages (Gestión de Competencias)
 * @función: Página principal de administración del sistema de competencias
 * @crítico: SÍ - Centro de control del sistema competencial LOMLOE
 * @dependencias: useCompetencies, ExitProfileView, CompetencyForm
 * @relacionado_con: Sistema competencial, evaluación formativa
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Tabs,
  Typography,
  Space,
  Button,
  Statistic,
  Alert,
  Tooltip,
} from 'antd';
import {
  BookOutlined,
  FileTextOutlined,
  SettingOutlined,
  PlusOutlined,
  EyeOutlined,
  BarChartOutlined,
} from '@ant-design/icons';
import ExitProfileView from '../competencies/ExitProfileView';
import { useExitProfiles } from '../../hooks/useCompetencies';
import StaggerContainer, { StaggerItem } from '@components/animations/StaggerContainer';
import HoverCard, { StatCard } from '@components/animations/HoverCard';
import FadeInUp from '@components/animations/FadeInUp';
import { Page, PageHeader } from '@/components/ui';

const { Title, Text } = Typography;
const { TabPane } = Tabs;

const CompetenciesManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview');
  
  // Datos de estadísticas (en una implementación real vendrían de la API)
  const { data: infantilProfiles } = useExitProfiles('INFANTIL');
  const { data: primariaProfiles } = useExitProfiles('PRIMARIA');
  const { data: secundariaProfiles } = useExitProfiles('SECUNDARIA');

  const totalCompetencies = (infantilProfiles?.length || 0) + 
                           (primariaProfiles?.length || 0) + 
                           (secundariaProfiles?.length || 0);

  return (
    <Page>
      {/* Header */}
      <PageHeader
        title="Gestión de Competencias"
        subtitle="Administración del sistema competencial español (LOMLOE)"
        icon={<BookOutlined />}
        actions={
          <Space>
            <Tooltip title="Próximamente: usa la generación de currículo para crear competencias específicas, criterios y saberes">
              <Button type="primary" icon={<PlusOutlined />} disabled>
                Nueva Competencia
              </Button>
            </Tooltip>
            <Tooltip title="Próximamente">
              <Button icon={<SettingOutlined />} disabled>
                Configuración
              </Button>
            </Tooltip>
          </Space>
        }
      />

      {/* Stats Cards */}
      <StaggerContainer staggerDelay={0.15} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <StatCard
            title="Total Competencias"
            value={totalCompetencies}
            icon={<BookOutlined />}
            trend="up"
            trendValue="8 competencias clave"
            className="h-full"
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            title="Infantil"
            value={infantilProfiles?.length || 0}
            icon={<FileTextOutlined />}
            trend="neutral"
            trendValue="Educación Infantil"
            className="h-full"
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            title="Primaria"
            value={primariaProfiles?.length || 0}
            icon={<FileTextOutlined />}
            trend="up"
            trendValue="Educación Primaria"
            className="h-full"
          />
        </StaggerItem>
        <StaggerItem>
          <StatCard
            title="Secundaria"
            value={secundariaProfiles?.length || 0}
            icon={<FileTextOutlined />}
            trend="up"
            trendValue="Educación Secundaria"
            className="h-full"
          />
        </StaggerItem>
      </StaggerContainer>

      {/* Alert informativo */}
      <FadeInUp delay={0.3}>
        <Alert
          message="Sistema de Competencias Clave LOMLOE"
          description="El Perfil de Salida del alumnado al término de la enseñanza básica fija las competencias clave que el alumnado debe haber desarrollado al finalizar la enseñanza básica e introduce orientaciones sobre el nivel de desempeño esperado al término de cada etapa educativa."
          type="info"
          showIcon
          icon={<BookOutlined />}
        />
      </FadeInUp>

      {/* Main Content Tabs */}
      <FadeInUp delay={0.4}>
        <Card className="shadow-sm">
          <Tabs 
            activeKey={activeTab} 
            onChange={setActiveTab}
            size="large"
            tabBarExtraContent={
              <Space>
                <Tooltip title="Próximamente">
                  <Button icon={<EyeOutlined />} size="small" disabled>
                    Vista Completa
                  </Button>
                </Tooltip>
                <Tooltip title="Próximamente">
                  <Button icon={<BarChartOutlined />} size="small" disabled>
                    Estadísticas
                  </Button>
                </Tooltip>
              </Space>
            }
          >
            <TabPane 
              tab={
                <span>
                  <BookOutlined />
                  Perfil de Salida
                </span>
              } 
              key="exit-profile"
            >
              <ExitProfileView />
            </TabPane>
            
            <TabPane 
              tab={
                <span>
                  <FileTextOutlined />
                  Competencias Específicas
                </span>
              } 
              key="specific-competencies"
            >
              <div className="text-center py-12">
                <Space direction="vertical" size="large">
                  <FileTextOutlined style={{ fontSize: '48px', color: '#d9d9d9' }} />
                  <div>
                    <Title level={4} type="secondary">
                      Competencias Específicas
                    </Title>
                    <Text type="secondary">
                      Gestión de competencias específicas por área y materia
                    </Text>
                  </div>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => navigate('/admin/curriculum-generation')}
                  >
                    Crear Competencia Específica
                  </Button>
                </Space>
              </div>
            </TabPane>
            
            <TabPane 
              tab={
                <span>
                  <SettingOutlined />
                  Criterios de Evaluación
                </span>
              } 
              key="evaluation-criteria"
            >
              <div className="text-center py-12">
                <Space direction="vertical" size="large">
                  <SettingOutlined style={{ fontSize: '48px', color: '#d9d9d9' }} />
                  <div>
                    <Title level={4} type="secondary">
                      Criterios de Evaluación
                    </Title>
                    <Text type="secondary">
                      Configuración de criterios de evaluación por competencia
                    </Text>
                  </div>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => navigate('/admin/curriculum-generation')}
                  >
                    Crear Criterio de Evaluación
                  </Button>
                </Space>
              </div>
            </TabPane>

            <TabPane 
              tab={
                <span>
                  <BarChartOutlined />
                  Saberes Básicos
                </span>
              } 
              key="basic-knowledge"
            >
              <div className="text-center py-12">
                <Space direction="vertical" size="large">
                  <BarChartOutlined style={{ fontSize: '48px', color: '#d9d9d9' }} />
                  <div>
                    <Title level={4} type="secondary">
                      Saberes Básicos
                    </Title>
                    <Text type="secondary">
                      Gestión de saberes básicos y conocimientos fundamentales
                    </Text>
                  </div>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => navigate('/admin/curriculum-generation')}
                  >
                    Crear Saber Básico
                  </Button>
                </Space>
              </div>
            </TabPane>
          </Tabs>
        </Card>
      </FadeInUp>
    </Page>
  );
};

export default CompetenciesManagementPage;