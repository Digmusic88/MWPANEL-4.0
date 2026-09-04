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
  { to: '/teacher/planificacion', icon: <CalendarOutlined />, label: 'Planificación', sub: 'Tu plan de clases', isNew: true },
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
            <button
              type="button"
              className="mw-dashboard-action"
              onClick={() => nav(tile.to)}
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
