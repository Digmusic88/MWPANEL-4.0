import { LessonQuizQuestion, LessonQuizQuestionType } from '../entities/lesson-quiz-question.entity';
import { isLessonQuizAnswerCorrect } from './lesson-quizzes.service';

const question = (type: LessonQuizQuestionType, correctAnswer: unknown, extra: Partial<LessonQuizQuestion> = {}) => Object.assign(new LessonQuizQuestion(), {
  type,
  correctAnswer,
  ignoreAccents: true,
  caseSensitive: false,
  ...extra,
});

describe('LessonQuizzesService scoring', () => {
  it('corrige opción única, múltiple, verdadero/falso y orden sin depender del orden en múltiple', () => {
    expect(isLessonQuizAnswerCorrect(question(LessonQuizQuestionType.SINGLE_CHOICE, 'b'), 'b')).toBe(true);
    expect(isLessonQuizAnswerCorrect(question(LessonQuizQuestionType.MULTIPLE_CHOICE, ['a', 'c']), ['c', 'a'])).toBe(true);
    expect(isLessonQuizAnswerCorrect(question(LessonQuizQuestionType.TRUE_FALSE, false), false)).toBe(true);
    expect(isLessonQuizAnswerCorrect(question(LessonQuizQuestionType.ORDERING, ['1', '2']), ['2', '1'])).toBe(false);
  });

  it('relaciona todos los conceptos y corrige selección sobre imagen', () => {
    expect(isLessonQuizAnswerCorrect(question(LessonQuizQuestionType.MATCHING, { a: '1', b: '2' }), { b: '2', a: '1' })).toBe(true);
    expect(isLessonQuizAnswerCorrect(question(LessonQuizQuestionType.IMAGE_HOTSPOT, 'zona-2'), 'zona-2')).toBe(true);
  });

  it('tolera tildes, mayúsculas y espacios cuando el docente lo permite', () => {
    const tolerant = question(LessonQuizQuestionType.FILL_BLANK, ['Córdoba', 'cordoba capital']);
    expect(isLessonQuizAnswerCorrect(tolerant, '  CORDOBA  ')).toBe(true);
    expect(isLessonQuizAnswerCorrect(tolerant, 'Cordoba capital')).toBe(true);
  });

  it('respeta tildes y mayúsculas cuando el docente activa el modo estricto', () => {
    const strict = question(LessonQuizQuestionType.FILL_BLANK, ['Córdoba'], { ignoreAccents: false, caseSensitive: true });
    expect(isLessonQuizAnswerCorrect(strict, 'Córdoba')).toBe(true);
    expect(isLessonQuizAnswerCorrect(strict, 'cordoba')).toBe(false);
  });
});
