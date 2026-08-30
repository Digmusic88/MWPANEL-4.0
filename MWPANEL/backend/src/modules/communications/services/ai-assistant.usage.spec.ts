import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import axios from 'axios';
import { AIAssistantService } from './ai-assistant.service';

describe('AIAssistantService durable usage and provider honesty', () => {
  let service: AIAssistantService;
  const aiUsageRepository: any = {
    query: jest.fn(),
    findOne: jest.fn(),
    increment: jest.fn(),
  };
  const systemSettingRepository: any = { findOne: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    service = Object.create(AIAssistantService.prototype);
    (service as any).logger = { log: jest.fn(), error: jest.fn(), warn: jest.fn() };
    (service as any).aiUsageRepository = aiUsageRepository;
    (service as any).systemSettingRepository = systemSettingRepository;
    systemSettingRepository.findOne.mockResolvedValue({ value: '2' });
  });

  it('reserva el consumo mediante un upsert atómico persistente', async () => {
    aiUsageRepository.query.mockResolvedValue([{ requestCount: 1 }]);
    await (service as any).reserveUserUsage('user-1', 'teacher');
    expect(aiUsageRepository.query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT'),
      expect.arrayContaining(['user-1', expect.any(String), 2]),
    );
  });

  it('rechaza de forma atómica una solicitud que supera el límite', async () => {
    aiUsageRepository.query.mockResolvedValue([]);
    await expect((service as any).reserveUserUsage('user-1', 'teacher'))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('no fabrica una respuesta cuando el proveedor no es compatible', async () => {
    jest.spyOn(service as any, 'getAIProvider').mockResolvedValue('unknown');
    await expect((service as any).callAIProvider('context', {}))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('envía la clave Gemini en cabecera y no la incorpora a la URL', async () => {
    jest.spyOn(service as any, 'getAPIKey').mockResolvedValue('gemini-secret');
    jest.spyOn(service as any, 'getAIModel').mockResolvedValue('gemini-model');
    const post = jest.spyOn(axios, 'post').mockResolvedValue({
      status: 200,
      data: { candidates: [{ content: { parts: [{ text: 'respuesta' }] } }] },
    } as any);

    await (service as any).callGeminiAPI('contexto', {});

    expect(post).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-model:generateContent',
      expect.any(Object),
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-goog-api-key': 'gemini-secret' }),
      }),
    );
    expect(post.mock.calls[0][0]).not.toContain('gemini-secret');
  });
});
