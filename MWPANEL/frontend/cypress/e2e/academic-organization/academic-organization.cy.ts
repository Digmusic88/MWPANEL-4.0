/// <reference types="cypress" />

describe('Organización académica', () => {
  const visitAsAdmin = () => {
    const rawState = Cypress.env('ADMIN_AUTH_STATE');
    expect(rawState, 'estado de autenticación efímero').to.exist;
    const serializedState =
      typeof rawState === 'string' ? rawState : JSON.stringify(rawState);

    cy.visit('/admin/academic-organization', {
      onBeforeLoad(window) {
        window.localStorage.setItem('mw-panel-auth', serializedState);
      },
    });
  };

  const expectLoadedOrganization = () => {
    cy.location('pathname', { timeout: 30_000 }).should(
      'eq',
      '/admin/academic-organization'
    );
    cy.contains('h1, h2, h3', 'Organización académica', {
      timeout: 30_000,
    }).should('be.visible');
    cy.contains('2026-2027').should('be.visible');
    cy.contains('.ant-statistic-title', 'Asignaciones', {
      timeout: 30_000,
    }).should('be.visible');
    cy.contains('.ant-tabs-tab', /^Grupos \(\d+\)$/).should('be.visible');
    cy.get('body')
      .should('not.contain.text', 'Error 500')
      .and('not.contain.text', 'Transaction failed')
      .and('not.contain.text', 'Invalid foreign key');
  };

  it('carga la vista administrativa del curso activo con datos reales', () => {
    visitAsAdmin();
    expectLoadedOrganization();

    cy.screenshot('academic-organization-admin-2026-2027', {
      capture: 'viewport',
    });
  });

  it('mantiene utilizable la vista en un móvil táctil', () => {
    cy.viewport(390, 844);
    visitAsAdmin();
    expectLoadedOrganization();
    cy.window().then(window => {
      expect(window.document.documentElement.scrollWidth).to.be.at.most(
        window.innerWidth + 1
      );
    });
    cy.screenshot('academic-organization-admin-mobile-390x844', {
      capture: 'viewport',
    });
  });

  it('permite alternar entre tabla, horario semanal y horario por aulas', () => {
    visitAsAdmin();
    expectLoadedOrganization();

    cy.contains('.ant-tabs-tab', /^Horario \(\d+\)$/).click();
    cy.get('[aria-label="Visualización del horario"]').should('be.visible');

    cy.contains('.ant-segmented-item', 'Horario semanal').click();
    cy.get('[data-testid="academic-weekly-schedule"]', {
      timeout: 20_000,
    }).should('be.visible');

    cy.contains('.ant-segmented-item', 'Por aulas').click();
    cy.get('[data-testid="academic-room-schedule"]', {
      timeout: 20_000,
    }).should('be.visible');

    cy.contains('.ant-segmented-item', 'Tabla').click();
    cy.get('[data-testid="academic-weekly-schedule"]').should('not.exist');
    cy.get('[data-testid="academic-room-schedule"]').should('not.exist');
  });
});
