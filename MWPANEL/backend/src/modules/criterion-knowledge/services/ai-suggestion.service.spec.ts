import axios from 'axios';
jest.mock('axios');

describe('generateRubricFromExamText parsing', () => {
  it('parsea criterios y normaliza a 5 descriptores + peso', async () => {
    const svc: any = Object.create(require('./ai-suggestion.service').AiSuggestionService.prototype);
    svc.getOpenRouterApiKey = async () => 'k';
    svc.logger = { warn: () => {} };
    (axios.post as jest.Mock).mockResolvedValue({
      data: { choices: [{ message: { content: '{"nombre":"Prueba Mates","criterios":[{"nombre":"Suma","descripcion":"resuelve sumas","peso":0.7,"descriptores":["nulo","mejorable","aceptable","bueno","excelente"]},{"nombre":"Resta","descriptores":["a","b"]}]}' } }] },
    });
    const r = await svc.generateRubricFromExamText('texto');
    expect(r.name).toBe('Prueba Mates');
    expect(r.criteria).toHaveLength(2);
    expect(r.criteria[0].descriptors).toEqual(['nulo', 'mejorable', 'aceptable', 'bueno', 'excelente']);
    expect(r.criteria[0].weight).toBe(0.7);
    expect(r.criteria[1].descriptors).toEqual(['a', 'b', '', '', '']); // normaliza a 5
    expect(r.criteria[1].weight).toBe(0); // sin peso -> 0 (fallback aplicado aguas abajo)
  });
});
