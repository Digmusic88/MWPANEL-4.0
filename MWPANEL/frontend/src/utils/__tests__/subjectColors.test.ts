import { getSubjectColor, normalizeSubjectAccent } from '../subjectColors';

describe('subject timetable colours', () => {
  it('uses the administrator colour before the name-based fallback', () => {
    const palette = getSubjectColor('Matemáticas', '#55784c');

    expect(palette.border).toBe('#55784C');
    expect(palette.background).not.toBe('#55784C');
    expect(palette.text).toBe('#17231E');
  });

  it('keeps a visible border when a very light colour is selected', () => {
    const palette = getSubjectColor('Asignatura', '#ffffff');

    expect(palette.background).toBe('#FFFFFF');
    expect(palette.border).not.toBe('#FFFFFF');
  });

  it('rejects malformed configured colours and preserves the fallback', () => {
    expect(normalizeSubjectAccent('red')).toBeNull();
    expect(getSubjectColor('Matemáticas', 'red')).toEqual(
      getSubjectColor('Matemáticas')
    );
  });
});
