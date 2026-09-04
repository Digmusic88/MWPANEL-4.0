import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '../../users/entities/user.entity';
import { AcademicSessionLifecycleService } from './academic-session-lifecycle.service';

describe('AcademicSessionLifecycleService schedule ownership', () => {
  const service = new AcademicSessionLifecycleService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any
  );
  const teacher = { id: 'teacher-user-1', role: UserRole.TEACHER };

  it('rechaza edición, previsualización de retirada y retirada antes de consultar datos', async () => {
    await expect(
      service.update(teacher, 'session-1', {} as any, 'idem-update')
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.previewArchive(teacher, 'session-1', {
        effectiveDate: '2026-09-01',
      })
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.archive(teacher, 'session-1', {} as any, 'idem-archive')
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
