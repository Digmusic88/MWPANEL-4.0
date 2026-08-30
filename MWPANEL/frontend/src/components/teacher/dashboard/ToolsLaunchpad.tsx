import type { ReactNode } from 'react';
import { Row, Col } from 'antd';
import {
  EditOutlined,
  CalendarOutlined,
  SolutionOutlined,
  AuditOutlined,
  InboxOutlined,
  TableOutlined,
  UserOutlined,
  ApartmentOutlined,
  AppstoreOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { SectionCard } from '@/components/ui';

interface Tile {
  to: string;
  icon: ReactNode;
  label: string;
  sub: string;
  isNew?: boolean;
}

const TILES: Tile[] = [
  { to: '/teacher/cuaderno', icon: <EditOutlined />, label: 'Cuaderno de notas', sub: 'Notas y evaluación' },
  { to: '/teacher/planificacion', icon: <CalendarOutlined />, label: 'Planificación', sub: 'Tu cuaderno docente', isNew: true },
  { to: '/teacher/criterion-assessment', icon: <SolutionOutlined />, label: 'Evaluación por criterios', sub: 'LOMLOE y saberes', isNew: true },
  { to: '/teacher/attendance', icon: <AuditOutlined />, label: 'Asistencia', sub: 'Control diario' },
  { to: '/teacher/todo', icon: <InboxOutlined />, label: 'Corrección', sub: 'Bandeja de entregas' },
  { to: '/teacher/shared-rubrics', icon: <TableOutlined />, label: 'Rúbricas', sub: 'Compartidas' },
  { to: '/teacher/students', icon: <UserOutlined />, label: 'Mis alumnos', sub: 'Fichas y progreso' },
  { to: '/teacher/subject-students', icon: <ApartmentOutlined />, label: 'Por asignatura', sub: 'Alumnos por materia' },
];

export default function ToolsLaunchpad() {
  const nav = useNavigate();
  return (
    <SectionCard title="Tus herramientas" icon={<AppstoreOutlined />}>
      <Row gutter={[12, 12]}>
        {TILES.map((tile) => (
          <Col xs={12} sm={8} lg={6} key={tile.to}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => nav(tile.to)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); nav(tile.to); } }}
              style={{
                cursor: 'pointer',
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '14px 12px',
                border: '1px solid var(--mw-border-light)',
                borderRadius: 'var(--mw-radius-md)',
                background: 'var(--mw-surface)',
                height: '100%',
                transition: 'background .15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--mw-surface-hover)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--mw-surface)'; }}
            >
              {tile.isNew && (
                <span
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 'var(--mw-radius-sm)',
                    background: 'var(--mw-primary-light)',
                    color: 'var(--mw-primary)',
                  }}
                >
                  Nuevo
                </span>
              )}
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
