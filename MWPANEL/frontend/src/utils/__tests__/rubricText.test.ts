import { describe, it, expect } from 'vitest';
import { buildRubricText } from '../rubricText';
import type { Rubric } from '../../hooks/useTaskRubrics';

const baseRubric: Rubric = {
  id: 'r-1',
  name: 'Rúbrica de redacción',
  description: 'Evalúa la calidad de la redacción argumentativa',
  maxScore: 10,
  criteria: [
    { id: 'c-2', name: 'Ortografía', description: 'Uso correcto de ortografía y puntuación', weight: 1, order: 2 },
    { id: 'c-1', name: 'Argumentación', description: 'Coherencia y solidez de los argumentos', weight: 1, order: 1 },
  ],
  levels: [],
  cells: [],
};

describe('buildRubricText', () => {
  it('incluye nombre, descripción y criterios ordenados por order', () => {
    const text = buildRubricText(baseRubric);
    expect(text).toContain('Rúbrica de redacción');
    expect(text).toContain('Evalúa la calidad de la redacción argumentativa');
    expect(text).toContain('Argumentación: Coherencia y solidez de los argumentos');
    expect(text).toContain('Ortografía: Uso correcto de ortografía y puntuación');
    // orden: Argumentación (order 1) debe aparecer antes que Ortografía (order 2)
    expect(text.indexOf('Argumentación')).toBeLessThan(text.indexOf('Ortografía'));
  });

  it('funciona sin descripción de rúbrica', () => {
    const text = buildRubricText({ ...baseRubric, description: '' });
    expect(text).toContain('Rúbrica de redacción');
    expect(text).toContain('Argumentación');
  });

  it('funciona sin criterios', () => {
    const text = buildRubricText({ ...baseRubric, criteria: [] });
    expect(text).toBe('Rúbrica de redacción\nEvalúa la calidad de la redacción argumentativa');
  });
});
