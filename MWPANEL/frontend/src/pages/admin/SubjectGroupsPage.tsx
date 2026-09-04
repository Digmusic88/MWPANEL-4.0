import React from 'react';
import { Navigate } from 'react-router-dom';

/**
 * Compatibilidad con enlaces antiguos. La composición de grupos ya no escribe
 * sobre las proyecciones legacy: toda gestión pasa por la fuente académica
 * canónica, donde se conservan vigencias, historial y auditoría.
 */
const SubjectGroupsPage: React.FC = () => (
  <Navigate to="/admin/academic-organization" replace />
);

export default SubjectGroupsPage;
