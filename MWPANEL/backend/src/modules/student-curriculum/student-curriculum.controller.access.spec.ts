import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '../users/entities/user.entity';
import { StudentCurriculumController } from './student-curriculum.controller';

describe('StudentCurriculumController academic-year authorization', () => {
  const teacherRequest = {
    user: { id: 'teacher-user', role: UserRole.TEACHER },
  };

  const build = (allowed = true) => {
    const service: any = {
      getSubjectCurriculum: jest.fn().mockResolvedValue({}),
      changeBlock: jest.fn().mockResolvedValue({}),
      addCourse: jest.fn().mockResolvedValue({}),
      removeCourse: jest.fn().mockResolvedValue({}),
    };
    const access: any = {
      canTeacherAccessStudentForSubject: jest
        .fn()
        .mockResolvedValue(allowed),
    };
    return {
      controller: new StudentCurriculumController(service, access),
      service,
      access,
    };
  };

  it('binds a read authorization to the requested academic year', async () => {
    const { controller, access, service } = build();

    await controller.get(
      'student-1',
      'subject-1',
      'academic-year-1',
      teacherRequest,
    );

    expect(access.canTeacherAccessStudentForSubject).toHaveBeenCalledWith(
      'teacher-user',
      'student-1',
      'subject-1',
      'academic-year-1',
    );
    expect(service.getSubjectCurriculum).toHaveBeenCalledWith(
      'student-1',
      'subject-1',
      'academic-year-1',
    );
  });

  it.each([
    ['changeBlock', 'changeBlock', { academicYearId: 'year-change', newCourseId: 'course-2', reason: 'Ajuste' }],
    ['addCourse', 'addCourse', { academicYearId: 'year-add', courseId: 'course-2', reason: 'Ajuste' }],
    ['removeCourse', 'removeCourse', { academicYearId: 'year-remove', reason: 'Ajuste' }],
  ])(
    'binds %s authorization to the academic year from its validated DTO',
    async (methodName, serviceMethod, dto) => {
      const { controller, access, service } = build();

      if (methodName === 'removeCourse') {
        await controller.removeCourse(
          'student-1',
          'subject-1',
          'course-1',
          dto as any,
          teacherRequest,
        );
      } else {
        await (controller as any)[methodName](
          'student-1',
          'subject-1',
          dto,
          teacherRequest,
        );
      }

      expect(access.canTeacherAccessStudentForSubject).toHaveBeenCalledWith(
        'teacher-user',
        'student-1',
        'subject-1',
        dto.academicYearId,
      );
      expect(service[serviceMethod]).toHaveBeenCalledTimes(1);
    },
  );

  it('fails before invoking the curriculum service for a foreign year/scope', async () => {
    const { controller, service } = build(false);

    await expect(
      controller.get(
        'student-foreign',
        'subject-1',
        'academic-year-foreign',
        teacherRequest,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.getSubjectCurriculum).not.toHaveBeenCalled();
  });
});
