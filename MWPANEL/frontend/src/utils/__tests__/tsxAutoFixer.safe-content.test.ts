import { describe, expect, it } from 'vitest';
import { createSafeTsxFromContent } from '../tsxAutoFixer';

describe('createSafeTsxFromContent', () => {
  it('genera un componente aunque el código original contenga texto extraíble', () => {
    const result = createSafeTsxFromContent(
      `const Lesson = () => <div>{"Contenido de clase"}</div>;`,
    );

    expect(result).toContain('Contenido de clase');
    expect(result).toContain('export default SafeComponent');
  });

  it('serializa título y contenido para que no puedan inyectar TSX ejecutable', () => {
    const maliciousTitle = `Cierre"}; window.alert('x');//`;
    const result = createSafeTsxFromContent(
      `const Lesson = () => <div>{"</div><script>alert('x')</script>"}</div>;`,
      maliciousTitle,
    );

    expect(result).toContain(JSON.stringify(maliciousTitle));
    expect(result).not.toContain(`title = "${maliciousTitle}"`);
    expect(result).toContain('{"</div><script>alert( | )</script>"}');
  });
});
