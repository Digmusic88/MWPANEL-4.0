import { HuggingFaceMCPService } from './huggingface-mcp.service';

describe('HuggingFaceMCPService local pedagogical analysis', () => {
  const service = new HuggingFaceMCPService();

  it('returns reproducible scores and competency codes for the same activity', async () => {
    const request = {
      title: 'Experimento de ciencias y cálculo',
      description: 'El alumnado investiga, formula una hipótesis y analiza datos.',
      stage: 'SECUNDARIA' as const,
    };

    const first = await service.analyzeActivity(request);
    const second = await service.analyzeActivity(request);
    const comparable = (items: typeof first) => items.map(({ id: _id, ...item }) => item);

    expect(first.length).toBeGreaterThan(0);
    expect(comparable(first)).toEqual(comparable(second));
    expect(first.some(item => item.competencyCode === 'STEM')).toBe(true);
  });

  it('does not invent random competencies for unrelated content', async () => {
    const suggestions = await service.analyzeActivity({
      title: 'Actividad',
      description: 'Contenido pendiente de definir',
      stage: 'PRIMARIA',
    });

    expect(suggestions).toEqual([]);
  });
});
