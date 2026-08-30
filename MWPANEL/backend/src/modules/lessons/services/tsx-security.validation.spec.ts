import { TsxSecurityService } from './tsx-security.service';

describe('TsxSecurityService validation', () => {
  let service: TsxSecurityService;

  beforeEach(() => {
    service = new TsxSecurityService();
  });

  it('acepta un componente React básico con dependencias permitidas', async () => {
    const result = await service.validateTsxCode(`
      import React from 'react';
      export default function Card() { return <div>Contenido</div>; }
    `);

    expect(result.securityIssues).toEqual([]);
    expect(result.isValid).toBe(true);
  });

  it.each([
    ["export default function X(){ eval('2+2'); return <div />; }", 'eval'],
    ["import fs from 'fs'; export default function X(){ return <div />; }", 'dependencia'],
    ["export default function X(){ fetch('https://example.com'); return <div />; }", 'red'],
  ])('rechaza código inseguro (%s)', async (sourceCode) => {
    const result = await service.validateTsxCode(sourceCode);
    expect(result.isValid).toBe(false);
    expect(result.securityIssues.length).toBeGreaterThan(0);
  });

  it('no ejecuta código que no supera la validación del sandbox', async () => {
    const result = await service.testTsxInSandbox(
      "export default function X(){ eval('2+2'); return <div />; }",
      {},
      { maxExecutionTime: Number.MAX_SAFE_INTEGER, allowNetworkRequests: true },
    );
    expect(result.success).toBe(false);
  });

  it('ejecuta un componente válido y devuelve su elemento real, sin fallback simulado', async () => {
    const result = await service.testTsxInSandbox(
      "import React from 'react'; export default function Card(props){ return <div>{props.title}</div>; }",
      { title: 'Real' },
    );

    expect(result.success).toBe(true);
    expect(result.output).toMatchObject({ type: 'div', children: ['Real'] });
  });

  it('no relaja la seguridad por parecer un artefacto generado', async () => {
    const result = await service.validateTsxCode(`
      import React from 'react';
      export default function Card(){ fetch('https://example.com'); return <div />; }
    `);

    expect(result.isValid).toBe(false);
    expect(result.securityIssues.join(' ')).toContain('fetch');
  });
});
