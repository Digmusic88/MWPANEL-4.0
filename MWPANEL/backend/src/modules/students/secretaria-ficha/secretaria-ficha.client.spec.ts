import { buildFichaUrl } from './secretaria-ficha.client';

describe('buildFichaUrl', () => {
  it('normaliza la barra final y codifica el identificador', () => {
    expect(buildFichaUrl('http://secretaria/api/', 'student/id')).toBe(
      'http://secretaria/api/secretaria/ficha/by-mwpanel/student%2Fid',
    );
  });
});
