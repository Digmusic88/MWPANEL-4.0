import { TsxSecurityService } from './tsx-security.service';

describe('TsxSecurityService', () => {
  const service = new TsxSecurityService();

  it('accepts standalone educational TSX using standard JavaScript APIs', async () => {
    const result = await service.validateTsxCode(`
      import React, { useMemo } from 'react';
      export default function Geometry() {
        const points = useMemo(() => [1, 2, 3].map((value) => Math.cos(value)), []);
        return <svg>{points.map((point) => <circle key={point} cx={point} cy={10} r={2} />)}</svg>;
      }
    `, ['react']);
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects TSX with invalid syntax', async () => {
    const result = await service.validateTsxCode(`
      import React from 'react';
      export default function Broken() { return <div>; }
    `);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((error) => error.includes('TypeScript'))).toBe(true);
  });
});
