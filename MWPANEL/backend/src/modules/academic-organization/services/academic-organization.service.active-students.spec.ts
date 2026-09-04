import { AcademicOrganizationService } from './academic-organization.service';

describe('AcademicOrganizationService — alumnos inactivos', () => {
  it('getGroupContext filtra por u."isActive" = true en la query de memberships', () => {
    const source = AcademicOrganizationService.prototype.getGroupContext.toString();
    expect(source).toContain('u."isActive" = true');
  });

  it('el contador studentCount del kanban filtra por usr."isActive" = true', () => {
    const source = AcademicOrganizationService.prototype.getGroupContext.toString();
    // getGroupContext es el único lugar de este fichero con el patrón de conteo;
    // el contador del kanban vive en el método que lista asignaciones — comprobamos
    // el fichero completo para no acoplarnos al nombre exacto del método.
    const fs = require('fs');
    const path = require('path');
    const fileContent = fs.readFileSync(
      path.join(__dirname, 'academic-organization.service.ts'),
      'utf8',
    );
    expect(fileContent).toContain('usr."isActive" = true) AS "studentCount"');
    expect(source).toBeDefined();
  });
});
