import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readSource = (path: string) =>
  readFileSync(resolve(process.cwd(), path), 'utf8');

describe('accesibilidad móvil de overlays', () => {
  it('carga la red de seguridad responsive después de los estilos generales', () => {
    const main = readSource('src/main.tsx');
    const responsiveIndex = main.indexOf('./styles/responsive.css');
    const mobileIndex = main.indexOf('./styles/mobile-accessibility.css');

    expect(responsiveIndex).toBeGreaterThan(-1);
    expect(mobileIndex).toBeGreaterThan(responsiveIndex);
  });

  it('mantiene modales dentro del viewport y el contenido desplazable', () => {
    const css = readSource('src/styles/mobile-accessibility.css');

    expect(css).toContain('width: calc(100vw - 16px) !important');
    expect(css).toContain('max-height: calc(100dvh - 16px)');
    expect(css).toContain('overflow-y: auto');
    expect(css).toContain("[class*='ant-col-']");
    expect(css).toContain('.ant-transfer-list');
    expect(css).toContain('min-height: 44px');
  });

  it('marca el selector de estudiantes de Test Yourself para su layout móvil', () => {
    const page = readSource('src/pages/teacher/TestYourselfPage.tsx');

    expect(page).toContain('test-yourself-student-alert');
    expect(page).toContain('test-yourself-student-modal');
    expect(page).toContain('test-yourself-student-transfer');
    expect(page).toContain("width: isMobile ? '100%' : 350");
  });
});
