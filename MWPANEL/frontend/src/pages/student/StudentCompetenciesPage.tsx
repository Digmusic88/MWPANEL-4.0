/**
 * @archivo: StudentCompetenciesPage.tsx
 * @módulo: Student Pages (Vista de Competencias del Estudiante)
 * @función: Dashboard de progreso competencial para estudiantes (radar LOMLOE)
 * @crítico: SÍ - Vista de progreso personal del sistema competencial
 * @dependencias: useStudentLomloeCompetencies, LomloeCompetencyRadar
 * @relacionado_con: Sistema competencial LOMLOE (criterion-assessment)
 */

import React, { useEffect, useState } from 'react';
import { Card, Spin, Alert, Button, Empty } from 'antd';
import { TrophyOutlined, ReloadOutlined } from '@ant-design/icons';
import LomloeCompetencyRadar from '@components/competencies/LomloeCompetencyRadar';
import FadeInUp from '@components/animations/FadeInUp';
import { useStudentLomloeCompetencies } from '@hooks/useStudentLomloeCompetencies';
import apiClient from '@services/apiClient';
import { Page, PageHeader } from '@/components/ui';

const StudentCompetenciesPage: React.FC = () => {
  const [selfStudentId, setSelfStudentId] = useState<string | undefined>(undefined);
  useEffect(() => {
    apiClient.get('/students/me')
      .then((r) => setSelfStudentId(r.data?.id))
      .catch(() => setSelfStudentId(undefined));
  }, []);
  const lomloe = useStudentLomloeCompetencies(selfStudentId);

  // Show loading state
  if (lomloe.loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Spin size="large">
          <div style={{ textAlign: 'center', marginTop: 20 }}>
            Cargando competencias del estudiante...
          </div>
        </Spin>
      </div>
    );
  }

  // Show error state
  if (lomloe.error) {
    return (
      <div className="flex justify-center items-center h-64">
        <Alert
          message="Error al cargar competencias"
          description={lomloe.error}
          type="error"
          showIcon
          action={
            <Button
              icon={<ReloadOutlined />}
              onClick={lomloe.refetch}
            >
              Reintentar
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <Page>
      {/* Header */}
      <PageHeader
        icon={<TrophyOutlined />}
        title="Mi Progreso en Competencias"
        subtitle="Seguimiento de tu desarrollo competencial"
      />

      {/* Radar LOMLOE a ancho completo */}
      <FadeInUp delay={0.3}>
        {lomloe.hasData && lomloe.byKey.length > 0 ? (
          <LomloeCompetencyRadar data={lomloe.byKey} height={400} />
        ) : (
          <Card className="h-96 flex items-center justify-center">
            <Empty
              description="No hay datos de competencias disponibles"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
            />
          </Card>
        )}
      </FadeInUp>
    </Page>
  );
};

export default StudentCompetenciesPage;
