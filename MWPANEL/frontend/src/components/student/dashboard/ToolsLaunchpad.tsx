import type { ReactNode } from 'react';
import { Row, Col } from 'antd';
import {
  TrophyOutlined, FileTextOutlined, CalendarOutlined, AuditOutlined,
  BulbOutlined, FolderOpenOutlined, EditOutlined, ProfileOutlined, AppstoreOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { SectionCard } from '@/components/ui';

interface Tile { to: string; icon: ReactNode; label: string; sub: string; }

const TILES: Tile[] = [
  { to: '/student/grades', icon: <TrophyOutlined />, label: 'Mis notas', sub: 'Calificaciones' },
  { to: '/student/tasks', icon: <FileTextOutlined />, label: 'Tareas', sub: 'Entregas y deberes' },
  { to: '/student/schedule', icon: <CalendarOutlined />, label: 'Horario', sub: 'Mis clases' },
  { to: '/student/test-yourself', icon: <AuditOutlined />, label: 'Test Yourself', sub: 'Autoevaluación' },
  { to: '/student/competencies', icon: <BulbOutlined />, label: 'Competencias', sub: 'Mi progreso' },
  { to: '/student/educational-resources', icon: <FolderOpenOutlined />, label: 'Recursos', sub: 'Material de clase' },
  { to: '/student/mis-apuntes', icon: <EditOutlined />, label: 'Mis apuntes', sub: 'Notas personales' },
  { to: '/student/expediente', icon: <ProfileOutlined />, label: 'Expediente', sub: 'Historial académico' },
];

export default function ToolsLaunchpad() {
  const nav = useNavigate();
  return (
    <SectionCard title="Accesos rápidos" icon={<AppstoreOutlined />}>
      <Row gutter={[12, 12]}>
        {TILES.map((tile) => (
          <Col xs={12} sm={8} lg={6} key={tile.to}>
            <button
              type="button"
              className="mw-dashboard-action"
              onClick={() => nav(tile.to)}
            >
              <span className="mw-dashboard-action__icon">{tile.icon}</span>
              <span className="mw-dashboard-action__label">{tile.label}</span>
              <span className="mw-dashboard-action__sub">{tile.sub}</span>
            </button>
          </Col>
        ))}
      </Row>
    </SectionCard>
  );
}
