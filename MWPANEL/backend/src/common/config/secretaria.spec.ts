import { normalizeSecretariaApiUrl } from './secretaria';

describe('normalizeSecretariaApiUrl', () => {
  it('normaliza barras finales y elimina query/hash de configuración', () => {
    expect(normalizeSecretariaApiUrl('https://secretaria.example/api/?x=1#fragment'))
      .toBe('https://secretaria.example/api');
  });

  it.each(['file:///tmp/data', 'javascript:alert(1)', 'not-a-url'])(
    'rechaza protocolos y valores inseguros: %s',
    value => expect(() => normalizeSecretariaApiUrl(value)).toThrow(),
  );
});
