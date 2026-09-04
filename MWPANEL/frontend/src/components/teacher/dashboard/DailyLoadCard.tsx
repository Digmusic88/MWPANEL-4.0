import { Badge, Progress, Space, Tag, Typography } from 'antd';
import { CheckCircleOutlined, DashboardOutlined, FireOutlined } from '@ant-design/icons';
import { SectionCard } from '@/components/ui';
import { calculateDailyLoad, DailyLoadInputs, DAILY_LOAD_CONFIG } from './dailyLoadRules';

const { Text } = Typography;

const visuals = {
  calm: { label: 'Día tranquilo', color: '#2f855a', status: 'success' as const, icon: <CheckCircleOutlined /> },
  medium: { label: 'Carga media', color: '#d97706', status: 'warning' as const, icon: <DashboardOutlined /> },
  intense: { label: 'Día intenso', color: '#dc2626', status: 'error' as const, icon: <FireOutlined /> },
};

export default function DailyLoadCard(input: DailyLoadInputs) {
  const result = calculateDailyLoad(input);
  const visual = visuals[result.level];
  const progress = Math.min(100, Math.round((result.score / DAILY_LOAD_CONFIG.thresholds.intense) * 100));
  return <SectionCard title="Carga del día" icon={<DashboardOutlined />}>
    <div className="flex items-center justify-between gap-3">
      <Space><Badge status={visual.status} /><Text strong style={{ color: visual.color, fontSize: 17 }}>{visual.icon} {visual.label}</Text></Space>
      <Tag bordered={false}>{result.score} puntos</Tag>
    </div>
    <Progress className="my-3" percent={progress} showInfo={false} strokeColor={visual.color} trailColor="#edf2ef" />
    <div className="grid grid-cols-3 gap-2 text-center">
      <div><strong className="block text-lg">{input.classesToday}</strong><Text type="secondary" className="text-xs">clases</Text></div>
      <div><strong className="block text-lg">{input.gradingPending}</strong><Text type="secondary" className="text-xs">por corregir</Text></div>
      <div><strong className="block text-lg">{input.staffTasksPending}</strong><Text type="secondary" className="text-xs">tareas</Text></div>
    </div>
    <Text type="secondary" className="mt-3 block text-xs">
      Resume la carga de tu jornada según tus clases y tareas pendientes.
    </Text>
  </SectionCard>;
}
