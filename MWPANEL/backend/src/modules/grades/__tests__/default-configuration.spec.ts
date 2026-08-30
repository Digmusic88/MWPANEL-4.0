import {
  GradeConfiguration,
  GradeComponent,
  GradingScale,
} from '../entities/grade-configuration.entity';

describe('GradeConfiguration.createDefaultConfiguration', () => {
  const make = () =>
    GradeConfiguration.createDefaultConfiguration(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

  it('incluye CUADERNO al 100%', () => {
    const wc = make().weightConfiguration!;
    expect(wc[GradeComponent.CUADERNO]).toMatchObject({
      weight: 100,
      enabled: true,
      minimumItems: 1,
      scale: GradingScale.NUMERIC_0_100,
    });
  });

  it('NO incluye EXAMS/TASKS/ACTIVITIES/EVALUATIONS (sustituidos por CUADERNO)', () => {
    const wc = make().weightConfiguration!;
    expect(wc[GradeComponent.EXAMS]).toBeUndefined();
    expect(wc[GradeComponent.TASKS]).toBeUndefined();
    expect(wc[GradeComponent.ACTIVITIES]).toBeUndefined();
    expect(wc[GradeComponent.EVALUATIONS]).toBeUndefined();
  });

  it('NO incluye CRITERIA por defecto (se activa manualmente vía el modal)', () => {
    const wc = make().weightConfiguration!;
    expect(wc[GradeComponent.CRITERIA]).toBeUndefined();
  });

  it('los componentes habilitados suman 100', () => {
    const wc = make().weightConfiguration!;
    const total = Object.values(wc)
      .filter((c: any) => c.enabled)
      .reduce((sum: number, c: any) => sum + c.weight, 0);
    expect(total).toBe(100);
  });

  it('mantiene escala 0-100 y umbral de aprobado', () => {
    const cfg = make();
    expect(cfg.defaultScale).toBe(GradingScale.NUMERIC_0_100);
    expect(cfg.passingGrade).toBe(50.0);
    expect(cfg.maximumGrade).toBe(100.0);
  });
});
