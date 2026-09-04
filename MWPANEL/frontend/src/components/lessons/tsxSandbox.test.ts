import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { escapeInlineScript, prepareTsxArtifact } from './tsxSandbox';

describe('TSX artifact preparation', () => {
  it('compiles a standalone React TSX default component', () => {
    const result = prepareTsxArtifact(`
      import React, { useState } from 'react';
      export default function Counter() {
        const [count] = useState<number>(0);
        return <button>{count}</button>;
      }
    `);
    expect(result.componentName).toBe('Counter');
    expect(result.code).toContain('React.createElement');
    expect(result.code).toContain('window.__MW_ARTIFACT_COMPONENT__ = Counter');
  });

  it('rejects dependencies that are not available inside the isolated runtime', () => {
    expect(() => prepareTsxArtifact(`
      import React from 'react';
      import Chart from 'external-chart';
      export default function ChartArtifact() { return <Chart />; }
    `)).toThrow('external-chart');
  });

  it('neutralizes closing script tags before srcDoc injection', () => {
    expect(escapeInlineScript('</script><div>')).toBe('<\\/script><div>');
  });

  it('compiles the full geometry laboratory sample used in Tema 1', () => {
    const source = readFileSync(
      resolve(process.cwd(), '../examples/tsx/laboratorio-cuerpos-geometricos.tsx'),
      'utf8',
    );
    const result = prepareTsxArtifact(source);

    expect(result.componentName).toBe('GeometryLab');
    expect(result.code).toContain('window.__MW_ARTIFACT_COMPONENT__ = GeometryLab');
  });
});
