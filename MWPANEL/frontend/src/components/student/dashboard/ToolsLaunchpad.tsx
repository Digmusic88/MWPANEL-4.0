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
            <div
              role="button"
              tabIndex={0}
              onClick={() => nav(tile.to)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav(tile.to); } }}
              style={{
                cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6,
                padding: '14px 12px', border: '1px solid var(--mw-border-light)',
                borderRadius: 'var(--mw-radius-md)', background: 'var(--mw-surface)', height: '100%',
                transition: 'background .15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--mw-surface-hover)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--mw-surface)'; }}
            >
              <span style={{ fontSize: 22, color: 'var(--mw-primary)' }}>{tile.icon}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--mw-text)' }}>{tile.label}</span>
              <span style={{ fontSize: 12, color: 'var(--mw-text-secondary)' }}>{tile.sub}</span>
            </div>
          </Col>
        ))}
      </Row>
    </SectionCard>
  );
}
