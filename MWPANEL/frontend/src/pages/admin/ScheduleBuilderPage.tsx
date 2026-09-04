import React from 'react';
import { Navigate } from 'react-router-dom';

/** Compatibilidad con la ruta del antiguo constructor de horarios. */
const ScheduleBuilderPage: React.FC = () => (
  <Navigate to="/admin/academic-organization" replace />
);

export default ScheduleBuilderPage;
