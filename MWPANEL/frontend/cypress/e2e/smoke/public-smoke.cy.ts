/// <reference types="cypress" />

describe('Public smoke checks', () => {
  it('serves the login screen without browser errors', () => {
    const errors: string[] = [];
    cy.on('window:before:load', (win) => {
      cy.stub(win.console, 'error').callsFake((...args: unknown[]) => {
        errors.push(args.map(String).join(' '));
      });
    });

    cy.visit('/login');
    cy.get('input').not('[type="password"]').first().should('be.visible');
    cy.get('input[type="password"]').should('be.visible');
    cy.get('button[type="submit"]').should('be.enabled');
    cy.then(() => expect(errors, errors.join('\n')).to.deep.equal([]));
  });

  it('exposes a healthy backend through the configured API', () => {
    cy.request(`${Cypress.env('API_URL')}/health/status`).then((response) => {
      expect(response.status).to.eq(200);
      expect(String(response.body.status).toLowerCase()).to.eq('ok');
    });
  });

  it('redirects a protected route to login without a session', () => {
    cy.visit('/admin/dashboard');
    cy.location('pathname').should('eq', '/login');
  });
});
