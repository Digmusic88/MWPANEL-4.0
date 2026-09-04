import { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { ClassGroupsController } from './class-groups.controller';
import { ClassGroupsService } from './class-groups.service';
import { TeacherAccessService } from '../../common/teacher-access/teacher-access.service';
import { FamilyAccessService } from '../../common/family-access/family-access.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../users/entities/user.entity';

class TestIdentityGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const actors: Record<string, any> = {
      teacher: { role: UserRole.TEACHER, sub: 'teacher-user', teacherId: 'teacher-own' },
      student: { role: UserRole.STUDENT, sub: 'student-user', studentId: 'student-own' },
      family: { role: UserRole.FAMILY, sub: 'family-user' },
      admin: { role: UserRole.ADMIN, sub: 'admin-user' },
    };
    req.user = actors[String(req.headers['x-test-actor'])] || actors.teacher;
    return true;
  }
}

describe('Class groups HTTP scope', () => {
  let app: INestApplication;
  const ownGroup = {
    id: 'group-own',
    students: [
      { id: 'student-own', user: { isActive: true, profile: { firstName: 'Visible' } } },
      { id: 'student-peer', user: { isActive: true, profile: { firstName: 'Peer' } } },
    ],
  };
  const foreignGroup = {
    id: 'group-foreign',
    students: [{ id: 'student-foreign', user: { isActive: true, profile: { firstName: 'Foreign' } } }],
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ClassGroupsController],
      providers: [
        {
          provide: ClassGroupsService,
          useValue: {
            findAll: jest.fn().mockResolvedValue([ownGroup, foreignGroup]),
            findOne: jest.fn(async (id: string) => id === 'group-own' ? ownGroup : foreignGroup),
          },
        },
        {
          provide: TeacherAccessService,
          useValue: {
            getAccessibleClassGroupIds: jest.fn().mockResolvedValue(['group-own']),
            getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']),
          },
        },
        {
          provide: FamilyAccessService,
          useValue: { getAccessibleStudentIds: jest.fn().mockResolvedValue(['student-own']) },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(TestIdentityGuard)
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => app.close());

  it('deniega UUID ajeno en acceso directo y permite el propio', async () => {
    await request(app.getHttpServer())
      .get('/class-groups/group-foreign')
      .set('x-test-actor', 'teacher')
      .expect(403);

    const response = await request(app.getHttpServer())
      .get('/class-groups/group-own')
      .set('x-test-actor', 'teacher')
      .expect(200);
    expect(response.body.students.map((student: any) => student.id)).toEqual(['student-own']);
  });

  it('un listado de alumno o familia no contiene perfiles de otros menores', async () => {
    for (const actor of ['student', 'family']) {
      const response = await request(app.getHttpServer())
        .get('/class-groups')
        .set('x-test-actor', actor)
        .expect(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].students.map((student: any) => student.id)).toEqual(['student-own']);
      expect(JSON.stringify(response.body)).not.toContain('Peer');
      expect(JSON.stringify(response.body)).not.toContain('Foreign');
    }
  });

  it('administración mantiene el acceso global', async () => {
    const response = await request(app.getHttpServer())
      .get('/class-groups')
      .set('x-test-actor', 'admin')
      .expect(200);
    expect(response.body.map((group: any) => group.id)).toEqual(['group-own', 'group-foreign']);
  });
});
