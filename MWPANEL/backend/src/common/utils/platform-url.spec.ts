describe('platform URL', () => {
  const original = process.env.PLATFORM_URL;

  afterEach(() => {
    jest.resetModules();
    if (original === undefined) delete process.env.PLATFORM_URL;
    else process.env.PLATFORM_URL = original;
  });

  it('normaliza la barra final y concatena rutas', async () => {
    process.env.PLATFORM_URL = 'https://panel.example.test/';
    const { PUBLIC_PLATFORM_URL, publicPlatformUrl } = await import('./platform-url');
    expect(PUBLIC_PLATFORM_URL).toBe('https://panel.example.test');
    expect(publicPlatformUrl('/family')).toBe('https://panel.example.test/family');
  });
});
