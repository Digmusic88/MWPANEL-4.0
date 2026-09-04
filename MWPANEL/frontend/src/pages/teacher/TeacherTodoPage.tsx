/**
 * @archivo: TeacherTodoPage.tsx
 * @módulo: Teacher (Página Dashboard TODO)
 * @función: Página principal del dashboard de tareas pendientes
 * @características:
 *   - Layout responsive
 *   - Integración con TeacherTodoDashboard
 *   - Breadcrumbs y navegación
 *   - Protección por roles
 */

import React from 'react';
import { CheckSquareOutlined } from '@ant-design/icons';
import TeacherTodoDashboard from '@components/teacher/TeacherTodoDashboard';
import SectionInfoBanner from '../../components/common/SectionInfoBanner';
import { Page, PageHeader } from '@/components/ui';

const TeacherTodoPage: React.FC = () => {
  return (
    <Page>
      <PageHeader title="Tareas Pendientes" icon={<CheckSquareOutlined />} />
      <SectionInfoBanner text="Tu cola de entregas por corregir." />
      <TeacherTodoDashboard />
    </Page>
  );
};

export default TeacherTodoPage;