import { useCallback, useEffect, useState } from 'react';
import { Row, Col, Skeleton, Button } from 'antd';
import { ExclamationCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import { Page, EmptyState } from '@/components/ui';
import DashboardHero from '@/components/dashboard/DashboardHero';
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
import DailyLoadCard from './DailyLoadCard';
import { useStaffTaskCounts } from '../../../hooks/useStaffTaskCounts';
import { buildTeacherDailySummary } from './dailySummary';
import SchoolTodayCard from './SchoolTodayCard';

dayjs.locale('es');

export default function TeacherDashboardHome() {
  const [overview, setOverview] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasAcademia, setHasAcademia] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { counts: staffTaskCounts, refetch: refetchStaffTasks } = useStaffTaskCounts();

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
    const refresh = () => {
      teacherDashboardService.getOverview().then(setOverview).catch(() => undefined);
      void refetchStaffTasks();
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('mw:academic-updated', refresh);
    window.addEventListener('mw:workload-updated', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('mw:academic-updated', refresh);
      window.removeEventListener('mw:workload-updated', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refetchStaffTasks]);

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
  const currentTime = dayjs().format('HH:mm');
  const nextActivity = todayRows.find((row) => row.startTime >= currentTime) || null;
  const dailySummary = buildTeacherDailySummary({
    classesToday: todayRows.length,
    attendancePending: overview?.pending.attendance || 0,
    gradingPending: overview?.pending.grading || 0,
    nextActivity: nextActivity ? { subjectName: nextActivity.subjectName, startTime: nextActivity.startTime } : null,
  });

  if (loading) {
    return (
      <Page maxWidth={1440} className="mw-dashboard mw-dashboard--teacher">
        <Skeleton active paragraph={{ rows: 2 }} />
        <Skeleton active paragraph={{ rows: 4 }} />
        <Skeleton active paragraph={{ rows: 4 }} />
      </Page>
    );
  }

  if (error || !overview) {
    return (
      <Page maxWidth={1440} className="mw-dashboard mw-dashboard--teacher">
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
    <Page maxWidth={1440} className="mw-dashboard mw-dashboard--teacher">
      <DashboardHero
        variant="teacher"
        name={overview.teacher.firstName || 'profesor'}
        roleLabel="Área docente"
        description={dailySummary}
        context={[
          overview.teacher.position,
          overview.teacher.department,
          overview.academicYear ? `Curso ${overview.academicYear}` : null,
        ].filter(Boolean).join(' · ')}
      />
      <TodayClasses rows={todayRows} />
      <SchoolTodayCard />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <DailyLoadCard
            classesToday={todayRows.length}
            gradingPending={overview.pending.grading}
            staffTasksPending={staffTaskCounts.total}
          />
        </Col>
        <Col xs={24} lg={8}>
          <AttentionList
            grading={overview.pending.grading}
            attendance={overview.pending.attendance}
            unplanned={unplanned}
          />
        </Col>
        <Col xs={24} lg={8}>
          <ToolsLaunchpad />
        </Col>
      </Row>
      <DashboardKpiStrip kpis={overview.kpis} />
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
