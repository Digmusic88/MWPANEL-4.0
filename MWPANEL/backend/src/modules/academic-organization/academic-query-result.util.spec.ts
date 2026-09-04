import { academicMutationRows } from './academic-query-result.util';

describe('academicMutationRows', () => {
  it('desempaqueta la forma PostgreSQL de TypeORM para UPDATE y DELETE', () => {
    const rows = [{ id: 'row-1' }];

    expect(academicMutationRows([[...rows], 1])).toEqual(rows);
  });

  it('conserva la forma plana usada por INSERT y dobles de prueba antiguos', () => {
    const rows = [{ id: 'row-1' }, { id: 'row-2' }];

    expect(academicMutationRows(rows)).toBe(rows);
  });

  it('devuelve cero filas cuando una mutación optimista no afectó registros', () => {
    expect(academicMutationRows([[], 0])).toEqual([]);
  });

  it('tolera resultados no tabulares sin inventar filas', () => {
    expect(academicMutationRows(undefined)).toEqual([]);
    expect(academicMutationRows({ rowCount: 1 })).toEqual([]);
  });
});
