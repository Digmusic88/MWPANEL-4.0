import React, { useEffect, useState } from 'react';
import { Select, Space, Empty, Spin } from 'antd';
import apiClient from '@services/apiClient';
import ExpedienteViewer from '@/components/academic-records/ExpedienteViewer';
import WeeklyHoursPanel from '@/components/schedule/WeeklyHoursPanel';
import BetaSectionBanner from '@/components/common/BetaSectionBanner';
import { Page, PageHeader } from '@/components/ui';

interface FamilyChild {
  id: string;
  user?: {
    profile?: {
      firstName?: string;
      lastName?: string;
    };
  };
}

const childName = (c: FamilyChild): string => {
  const first = c.user?.profile?.firstName || '';
  const last = c.user?.profile?.lastName || '';
  return `${first} ${last}`.trim() || 'Alumno';
};

const FamilyExpedientePage: React.FC = () => {
  const [children, setChildren] = useState<FamilyChild[]>([]);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [canDownloadPdf, setCanDownloadPdf] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient.get('/families/my-children');
        const list: FamilyChild[] = res.data || [];
        if (cancelled) return;
        setChildren(list);
        if (list.length > 0) setSelectedId(list[0].id);
      } catch {
        if (!cancelled) setChildren([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Resolver si la familia puede descargar el boletín PDF para el hijo/a seleccionado
  // (lo decide el admin: visibilidad global / por curso / por alumno). Por defecto
  // (mientras carga o si falla) NO se muestra el botón.
  useEffect(() => {
    let cancelled = false;
    setCanDownloadPdf(false);
    if (!selectedId) return;
    (async () => {
      try {
        const res = await apiClient.get(`/academic-records/family-report-visibility/resolve/${selectedId}`);
        if (!cancelled) setCanDownloadPdf(res.data?.enabled === true);
      } catch {
        if (!cancelled) setCanDownloadPdf(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  if (loading) return <Spin />;
  if (children.length === 0) return <Empty description="No hay alumnos asociados a esta familia" />;

  return (
    <Page>
      <PageHeader
        title="Expediente académico"
        actions={
          <Space>
            <span>Hijo/a:</span>
            <Select
              style={{ width: 260 }}
              value={selectedId}
              onChange={setSelectedId}
              options={children.map((c) => ({ value: c.id, label: childName(c) }))}
            />
          </Space>
        }
      />
      <BetaSectionBanner />
      {/* Vista de familia simplificada: el botón de boletín PDF solo se muestra si el
          admin lo ha habilitado para este alumno/a (global / por curso / por alumno),
          y sin la tarjeta de criterios/saberes LOMLOE. */}
      {selectedId && (
        <>
          <div style={{ marginBottom: 16 }}>
            <WeeklyHoursPanel source={{ mode: 'student', studentId: selectedId }} />
          </div>
          <ExpedienteViewer studentId={selectedId} showPdfButton={canDownloadPdf} showLomloeProgress={false} hideGrouping />
        </>
      )}
    </Page>
  );
};

export default FamilyExpedientePage;
