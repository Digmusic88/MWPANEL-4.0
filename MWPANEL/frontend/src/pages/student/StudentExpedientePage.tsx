import React, { useEffect, useState } from 'react';
import { Spin, Empty } from 'antd';
import apiClient from '@services/apiClient';
import ExpedienteViewer from '@/components/academic-records/ExpedienteViewer';
import BetaSectionBanner from '@/components/common/BetaSectionBanner';
import { Page, PageHeader } from '@/components/ui';

const StudentExpedientePage: React.FC = () => {
  const [studentId, setStudentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Reuses the same endpoint as StudentDashboard (/students/me returns {id, ...})
        const res = await apiClient.get('/students/me');
        if (cancelled) return;
        setStudentId(res.data?.id || null);
      } catch {
        if (!cancelled) setStudentId(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <Spin />;
  if (!studentId) return <Empty description="No se pudo cargar tu expediente" />;

  return (
    <Page>
      <PageHeader title="Mi expediente" />
      <BetaSectionBanner />
      <ExpedienteViewer studentId={studentId} showPdfButton={false} hideGrouping />
    </Page>
  );
};

export default StudentExpedientePage;
