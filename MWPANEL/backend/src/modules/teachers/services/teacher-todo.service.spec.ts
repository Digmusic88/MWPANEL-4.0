import { TaskType } from '../../tasks/entities/task.entity';
import { TeacherTodoService } from './teacher-todo.service';

describe('TeacherTodoService', () => {
  const makeSelectQuery = (rows: any[]) => {
    const query: any = {};
    for (const method of ['leftJoin', 'innerJoin', 'select', 'addSelect', 'where', 'andWhere', 'groupBy', 'addGroupBy', 'orderBy']) {
      query[method] = jest.fn().mockReturnValue(query);
    }
    query.getRawMany = jest.fn().mockResolvedValue(rows);
    return query;
  };

  it('usa datos reales, limita al curso vigente y calcula los contadores', async () => {
    const query = makeSelectQuery([{
      task_id: 'task-1',
      title: 'Fracciones',
      taskType: TaskType.EXAM,
      dueDate: new Date(Date.now() - 3_600_000),
      courseId: 'course-1',
      courseName: '3º ESO',
      subjectName: 'Matemáticas',
      pendingSubmissions: '1',
      toGradeSubmissions: '2',
      gradedSubmissions: '2',
      totalSubmissions: '5',
    }]);
    const service = new TeacherTodoService(
      { createQueryBuilder: jest.fn().mockReturnValue(query) } as any,
      {} as any,
      { getCurrentId: jest.fn().mockResolvedValue('year-2025-26') } as any,
    );

    const result = await service.getTeacherTodo('teacher-1');

    expect(query.andWhere).toHaveBeenCalledWith(
      'task.academicYearId = :academicYearId',
      { academicYearId: 'year-2025-26' },
    );
    expect(result).toEqual(expect.objectContaining({
      totalPending: 3,
      urgentCount: 1,
      overdueCount: 1,
    }));
    expect(result.items[0]).toEqual(expect.objectContaining({
      title: 'Fracciones',
      courseName: '3º ESO',
      subjectName: 'Matemáticas',
      totalSubmissions: 5,
    }));
    expect(JSON.stringify(result)).not.toMatch(/Temp Course|temp-course|No title found/);
  });

  it('no mezcla años al marcar tareas como revisadas', async () => {
    const execute = jest.fn().mockResolvedValue({ affected: 2 });
    const updateQuery: any = { execute };
    for (const method of ['update', 'set', 'where', 'andWhere']) {
      updateQuery[method] = jest.fn().mockReturnValue(updateQuery);
    }
    const service = new TeacherTodoService(
      { createQueryBuilder: jest.fn().mockReturnValue(updateQuery) } as any,
      {} as any,
      { getCurrentId: jest.fn().mockResolvedValue('year-2025-26') } as any,
    );

    await expect(service.markTasksAsReviewed('teacher-1', ['a', 'b'])).resolves.toEqual({ updated: 2 });
    expect(updateQuery.andWhere).toHaveBeenCalledWith(
      'teacherId = :teacherId',
      { teacherId: 'teacher-1' },
    );
    expect(updateQuery.andWhere).toHaveBeenCalledWith(
      'academicYearId = :academicYearId',
      { academicYearId: 'year-2025-26' },
    );
  });
});
