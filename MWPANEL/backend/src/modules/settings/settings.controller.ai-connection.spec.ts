import axios from 'axios';
import { SettingsController } from './settings.controller';

jest.mock('axios');

describe('SettingsController AI connection verification', () => {
  const controller = Object.create(SettingsController.prototype) as SettingsController;
  const get = axios.get as jest.MockedFunction<typeof axios.get>;

  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ status: 200, data: {} } as any);
  });

  it.each([
    ['anthropic', 'https://api.anthropic.com/v1/models'],
    ['openai', 'https://api.openai.com/v1/models'],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/models'],
    ['openrouter', 'https://openrouter.ai/api/v1/models'],
  ])('contacta realmente con %s', async (provider, url) => {
    await (controller as any).verifyAIProviderConnection(provider, 'secret-key');
    expect(get).toHaveBeenCalledWith(url, expect.objectContaining({ timeout: 8000 }));
  });

  it('no presenta como válida una credencial rechazada por el proveedor', async () => {
    get.mockRejectedValueOnce(new Error('401'));
    await expect((controller as any).verifyAIProviderConnection('openai', 'invalid'))
      .rejects.toThrow('401');
  });

  it('envía la clave Gemini en cabecera y nunca en la URL o query string', async () => {
    await (controller as any).verifyAIProviderConnection('gemini', 'secret-key');
    expect(get).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models',
      expect.objectContaining({
        params: { pageSize: 1 },
        headers: { 'x-goog-api-key': 'secret-key' },
      }),
    );
  });

  it('persiste también el modelo de OpenRouter', async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    (controller as any).settingsService = { update };
    jest.spyOn(controller, 'getAIAssistantStatus').mockResolvedValue({
      modelAnthropic: 'a', modelOpenAI: 'o', modelGemini: 'g', modelOpenRouter: 'old',
    } as any);
    const result = await controller.updateAIModels({ openrouterModel: ' provider/new ' });
    expect(update).toHaveBeenCalledWith('ai_model_openrouter', { value: 'provider/new' });
    expect(result.models.openrouter).toBe('provider/new');
  });
});
