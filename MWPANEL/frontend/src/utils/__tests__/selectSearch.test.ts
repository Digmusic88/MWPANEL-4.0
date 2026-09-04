import { describe, expect, it } from 'vitest';
import { matchesSelectOptionLabel } from '../selectSearch';

describe('matchesSelectOptionLabel', () => {
  it('filters string labels without distinguishing case or accents', () => {
    expect(
      matchesSelectOptionLabel('musica', {
        label: 'Música - 6.º de Primaria',
      })
    ).toBe(true);
  });

  it('does not throw when Ant Design supplies a non-string label', () => {
    expect(() =>
      matchesSelectOptionLabel('a', { label: { type: 'span' } })
    ).not.toThrow();
    expect(matchesSelectOptionLabel('a', { label: { type: 'span' } })).toBe(
      false
    );
  });

  it('handles missing option metadata safely', () => {
    expect(matchesSelectOptionLabel('a')).toBe(false);
  });
});

