import { validate } from 'class-validator';
import { CreateSubjectDto } from './create-subject.dto';

const validSubject = (color?: string) =>
  Object.assign(new CreateSubjectDto(), {
    name: 'Matemáticas',
    code: 'MAT-6P',
    weeklyHours: 4,
    courseId: '3a6a1de8-7f19-4ff3-b6d7-a53f8528cc10',
    ...(color === undefined ? {} : { color }),
  });

describe('CreateSubjectDto colour', () => {
  it('accepts an optional #RRGGBB timetable colour', async () => {
    await expect(validate(validSubject('#55784C'))).resolves.toHaveLength(0);
    await expect(validate(validSubject())).resolves.toHaveLength(0);
  });

  it('rejects CSS names, short hex and injected style values', async () => {
    for (const color of ['green', '#abc', '#123456;display:none']) {
      const errors = await validate(validSubject(color));
      expect(errors.some(error => error.property === 'color')).toBe(true);
    }
  });
});
