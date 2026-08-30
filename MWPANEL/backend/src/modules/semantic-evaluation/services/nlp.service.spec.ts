import { NlpService } from './nlp.service';

describe('NlpService local lexical mode', () => {
  it('reports its local mode honestly and generates reproducible vectors', async () => {
    const service = new NlpService({ get: jest.fn().mockReturnValue(undefined) } as any);
    await service.onModuleInit();

    const first = await service.generateEmbedding('Investigación científica y análisis de datos');
    const second = await service.generateEmbedding('Investigación científica y análisis de datos');

    expect(service.getModelInfo()).toMatchObject({
      mode: 'local_lexical',
      hasRemoteAPI: false,
      embeddingDimension: 768,
      ready: true,
    });
    expect(first).toHaveLength(768);
    expect(second).toEqual(first);
  });
});
