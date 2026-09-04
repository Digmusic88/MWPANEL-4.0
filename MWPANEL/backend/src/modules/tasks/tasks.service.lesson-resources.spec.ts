import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { assertTaskLessonResources } from './tasks.service';

const resource = (overrides: Record<string, any> = {}) => ({
  id: 'resource-1',
  createdById: 'teacher-user-1',
  lessonFolder: {
    workspace: { subjectAssignmentId: 'assignment-1' },
  },
  ...overrides,
}) as any;

describe('assertTaskLessonResources', () => {
  it('acepta materiales activos del profesor y de la misma asignación', () => {
    expect(() => assertTaskLessonResources(
      [resource()],
      ['resource-1'],
      'teacher-user-1',
      'assignment-1',
    )).not.toThrow();
  });

  it('rechaza un identificador inexistente o ya archivado', () => {
    expect(() => assertTaskLessonResources(
      [],
      ['missing-resource'],
      'teacher-user-1',
      'assignment-1',
    )).toThrow(BadRequestException);
  });

  it.each([
    { createdById: 'another-user' },
    { lessonFolder: { workspace: { subjectAssignmentId: 'another-assignment' } } },
  ])('rechaza materiales ajenos o de otra asignación', (overrides) => {
    expect(() => assertTaskLessonResources(
      [resource(overrides)],
      ['resource-1'],
      'teacher-user-1',
      'assignment-1',
    )).toThrow(ForbiddenException);
  });
});
