import { useCallback, useEffect, useState } from 'react';
import { Row, Col, Skeleton, Button } from 'antd';
import { ExclamationCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import { Page, PageHeader, EmptyState } from '@/components/ui';
import DynamicGreeting from '@/components/common/DynamicGreeting';
import BlogFeedPreview from '@/components/blog/BlogFeedPreview';
import { studentDashboardService, StudentOverview, StudentClass } from '../../../services/studentDashboardService';
import StudentKpiStrip from './StudentKpiStrip';
import TodayClasses from './TodayClasses';
import AttentionList from './AttentionList';
import ToolsLaunchpad from './ToolsLaunchpad';
import SubjectsOverview from './SubjectsOverview';
import UpcomingEvents from './UpcomingEvents';

dayjs.locale('es');

export default function StudentDashboardHome() {
  const [overview, setOverview] = useState<StudentOverview | null>(null);
  const [todayClasses, setTodayClasses] = useState<StudentClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await studentDashboardService.getOverview();
      setOverview(data);
    } catch (err) {
      console.error('Error cargando el panel del estudiante', err);
      setError('No se pudo cargar el panel');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reloadKey]);

  // "Hoy" se resuelve aparte y fail-soft: no debe romper el panel si el horario falla.
  useEffect(() => {
    let cancelled = false;
    studentDashboardService.getTodayClasses()
      .then((rows) => { if (!cancelled) setTodayClasses(rows); })
      .catch(() => { if (!cancelled) setTodayClasses([]); });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const rawLongDate = dayjs().format('dddd, D [de] MMMM [de] YYYY');
  const subtitle = rawLongDate.charAt(0).toUpperCase() + rawLongDate.slice(1);

  if (loading) {
    return (
      <Page>
        <PageHeader title="Mi Panel" subtitle={subtitle} />
        <Skeleton active paragraph={{ rows: 2 }} />
        <Skeleton active paragraph={{ rows: 4 }} />
        <Skeleton active paragraph={{ rows: 4 }} />
      </Page>
    );
  }

  if (error || !overview) {
    return (
      <Page>
        <PageHeader title="Mi Panel" subtitle={subtitle} />
        <EmptyState
          icon={<ExclamationCircleOutlined />}
          title="No se pudo cargar el panel"
          description="Vuelve a intentarlo en unos segundos."
          action={<Button type="primary" onClick={() => setReloadKey((k) => k + 1)}>Reintentar</Button>}
        />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title="Mi Panel" subtitle={subtitle} />
      <DynamicGreeting firstName={overview.student.firstName} lastName={overview.student.lastName} fallbackText="Estudiante" />
      <StudentKpiStrip kpis={overview.kpis} />
      <TodayClasses classes={todayClasses} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}><AttentionList attention={overview.attention} /></Col>
        <Col xs={24} lg={12}><ToolsLaunchpad /></Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}><SubjectsOverview subjects={overview.subjects} /></Col>
        <Col xs={24} lg={8}><UpcomingEvents /></Col>
        <Col xs={24} lg={8}><BlogFeedPreview compact title="Noticias del centro" /></Col>
      </Row>
    </Page>
  );
}
