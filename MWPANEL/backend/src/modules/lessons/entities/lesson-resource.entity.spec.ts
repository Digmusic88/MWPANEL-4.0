import { getMetadataArgsStorage } from 'typeorm';
import { LessonResource } from './lesson-resource.entity';

describe('LessonResource database mapping', () => {
  it('maps TSX dependencies to the PostgreSQL text array used by the migration', () => {
    const column = getMetadataArgsStorage().columns.find(
      (metadata) => metadata.target === LessonResource && metadata.propertyName === 'tsxDependencies',
    );

    expect(column).toBeDefined();
    expect(column?.options.type).toBe('text');
    expect(column?.options.array).toBe(true);
  });
});
