import { useCallback, useEffect, useState } from 'react';
import { Row, Col, Skeleton, Button } from 'antd';
import { ExclamationCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import { Page, PageHeader, EmptyState } from '@/components/ui';
import DynamicGreeting from '@/components/common/DynamicGreeting';
import BlogFeedPreview from '@/components/blog/BlogFeedPreview';
import { teacherDashboardService, TeacherOverview } from '../../../services/teacherDashboardService';
import { academiaService } from '../../../services/academiaService';
import { usePlanningRows } from '../../../hooks/usePlanningRows';
import type { EntryValue } from '../../../services/planningNotebookService';
import DashboardKpiStrip from './DashboardKpiStrip';
import TodayClasses from './TodayClasses';
import AttentionList from './AttentionList';
import ToolsLaunchpad from './ToolsLaunchpad';
import UpcomingEvents from './UpcomingEvents';
import RecentEvaluations from './RecentEvaluations';

dayjs.locale('es');

export default function TeacherDashboardHome() {
  const [overview, setOverview] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasAcademia, setHasAcademia] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await teacherDashboardService.getOverview();
      setOverview(data);
    } catch (err) {
      console.error('Error loading teacher dashboard overview', err);
      setError('No se pudo cargar el panel');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    let cancelled = false;
    academiaService.myGroups()
      .then((res) => { if (!cancelled) setHasAcademia(!!res?.hasAcademia); })
      .catch(() => { if (!cancelled) setHasAcademia(false); }); // fail-soft: sin academia de tarde por defecto
    return () => { cancelled = true; };
  }, []);

  const today = dayjs().format('YYYY-MM-DD');
  // Único usePlanningRows del Home: TodayClasses y AttentionList reciben datos derivados, no vuelven a pedirlos.
  const todayRows = usePlanningRows({ mode: 'day', date: today, hasAcademia, tick: 0 });

  const unplanned = todayRows.filter((r) => {
    const total = r.sections?.length || 0;
    if (total === 0) return true;
    const filled = Object.values(r.entries || {}).filter(
      (e: EntryValue) => !!(e && e.content && e.content.trim()),
    ).length;
    return filled === 0;
  }).length;

  const rawLongDate = dayjs().format('dddd, D [de] MMMM [de] YYYY');
  const subtitle = rawLongDate.charAt(0).toUpperCase() + rawLongDate.slice(1);

  if (loading) {
    return (
      <Page>
        <PageHeader title="Panel del Profesor" subtitle={subtitle} />
        <Skeleton active paragraph={{ rows: 2 }} />
        <Skeleton active paragraph={{ rows: 4 }} />
        <Skeleton active paragraph={{ rows: 4 }} />
      </Page>
    );
  }

  if (error || !overview) {
    return (
      <Page>
        <PageHeader title="Panel del Profesor" subtitle={subtitle} />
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
      <PageHeader title="Panel del Profesor" subtitle={subtitle} />
      <DynamicGreeting
        firstName={overview.teacher.firstName}
        showSubtext
        subtextContent={`${overview.teacher.position} · ${overview.teacher.department}`}
      />
      <DashboardKpiStrip kpis={overview.kpis} />
      <TodayClasses rows={todayRows} />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <AttentionList
            grading={overview.pending.grading}
            attendance={overview.pending.attendance}
            unplanned={unplanned}
          />
        </Col>
        <Col xs={24} lg={12}>
          <ToolsLaunchpad />
        </Col>
      </Row>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <UpcomingEvents />
        </Col>
        <Col xs={24} lg={8}>
          <RecentEvaluations items={overview.recentEvaluations} />
        </Col>
        <Col xs={24} lg={8}>
          <BlogFeedPreview compact title="Noticias del centro" />
        </Col>
      </Row>
    </Page>
  );
}
