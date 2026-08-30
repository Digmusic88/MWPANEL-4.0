describe('rubric preview row-major assembly', () => {
  it('ordena las cells criterio-por-banda (row-major) y pesos iguales', () => {
    const ai = { name: 'R', criteria: [
      { name: 'C1', description: '', descriptors: ['a0','a1','a2','a3'] },
      { name: 'C2', description: '', descriptors: ['b0','b1','b2','b3'] },
    ]};
    const levels = 4;
    const cells: { content: string }[] = [];
    for (let i = 0; i < ai.criteria.length; i++)
      for (let j = 0; j < levels; j++)
        cells.push({ content: ai.criteria[i].descriptors[j] || '' });
    expect(cells.map(c => c.content)).toEqual(['a0','a1','a2','a3','b0','b1','b2','b3']);
    const w = Math.round((1/ai.criteria.length)*10000)/10000;
    expect(w).toBe(0.5);
  });
});
