import { UserRole } from '../../users/entities/user.entity';
import { SecretariaTeacherReplicationController } from '../controllers/secretaria-teacher-replication.controller';
import { TeacherReplicationMode } from '../dto/reconcile-secretaria-teachers.dto';
import { SecretariaTeacherReplicationService } from './secretaria-teacher-replication.service';

const LOCAL_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const MW_TEACHER_ID = '44444444-4444-4444-8444-444444444444';
const CORRELATION_ID = '55555555-5555-4555-8555-555555555555';

function createService(queryHandler: (sql: string, params: any[]) => Promise<any[]>) {
  const manager = { query: jest.fn(queryHandler) };
  const dataSource = {
    query: jest.fn(async () => []),
    transaction: jest.fn(async (_isolation: string, work: any) => work(manager)),
  } as any;
  return {
    service: new SecretariaTeacherReplicationService(dataSource),
    dataSource,
    manager,
  };
}

describe('SecretariaTeacherReplicationService', () => {
  it('crea perfil, profesor y enlace dentro de la misma transacción', async () => {
    const { service, dataSource, manager } = createService(async (sql) => {
      if (sql.includes('FROM secretaria.teacher_replication_audit')) return [];
      if (sql.includes('FROM secretaria.teachers') && sql.includes('FOR UPDATE')) {
        return [{
          id: LOCAL_ID,
          fullName: 'Ana del Mar López',
          userId: USER_ID,
          mwPanelTeacherId: null,
          isActive: true,
        }];
      }
      if (sql.includes('FROM public.users')) {
        return [{ id: USER_ID, role: 'teacher', isActive: true }];
      }
      if (sql.includes('FROM public.teachers') && sql.includes('"userId"=$1')) return [];
      if (sql.includes('MAX(substring')) return [{ maxNumber: 8 }];
      if (sql.includes('INSERT INTO public.teachers')) {
        return [{ id: MW_TEACHER_ID, employeeNumber: `EMP-${new Date().getFullYear()}-0009` }];
      }
      return [];
    });

    const result: any = await service.reconcile(
      {
        teacherIds: [LOCAL_ID],
        correlationId: CORRELATION_ID,
        mode: TeacherReplicationMode.MANUAL,
      },
      ACTOR_ID,
    );

    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(0);
    expect(dataSource.transaction).toHaveBeenCalledWith('SERIALIZABLE', expect.any(Function));
    const sqlCalls = manager.query.mock.calls.map(([sql]) => sql as string);
    expect(sqlCalls.some((sql) => sql.includes('INSERT INTO public.user_profiles'))).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes('pg_advisory_xact_lock'))).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes('INSERT INTO public.teachers'))).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes('UPDATE secretaria.teachers SET mwpanel_teacher_id'))).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes('INSERT INTO secretaria.teacher_replication_audit'))).toBe(true);
    expect(sqlCalls.some((sql) => sql.includes('INSERT INTO public.users'))).toBe(false);
  });

  it('reutiliza el resultado confirmado al reintentar la misma correlación', async () => {
    const prior = {
      localTeacherId: LOCAL_ID,
      mwPanelTeacherId: MW_TEACHER_ID,
      employeeNumber: 'EMP-2026-0007',
      outcome: 'created',
    };
    const { service, manager } = createService(async (sql) => {
      if (sql.includes('FROM secretaria.teacher_replication_audit')) return [{ newState: prior }];
      throw new Error('No debe ejecutar otra consulta después de encontrar el resultado idempotente');
    });

    const result: any = await service.reconcile(
      { teacherIds: [LOCAL_ID], correlationId: CORRELATION_ID },
      ACTOR_ID,
    );

    expect(result.succeeded).toBe(1);
    expect((result.items[0] as any).replayed).toBe(true);
    expect(manager.query).toHaveBeenCalledTimes(1);
  });

  it('no cambia el rol de una identidad incompatible y no deja cambios parciales', async () => {
    const { service, dataSource, manager } = createService(async (sql) => {
      if (sql.includes('FROM secretaria.teacher_replication_audit')) return [];
      if (sql.includes('FROM secretaria.teachers')) {
        return [{
          id: LOCAL_ID,
          fullName: 'Docente',
          userId: USER_ID,
          mwPanelTeacherId: null,
          isActive: true,
        }];
      }
      if (sql.includes('FROM public.users')) {
        return [{ id: USER_ID, role: 'family', isActive: true }];
      }
      return [];
    });

    const result: any = await service.reconcile(
      { teacherIds: [LOCAL_ID], correlationId: CORRELATION_ID },
      ACTOR_ID,
    );

    expect(result.succeeded).toBe(0);
    expect(result.failed).toBe(1);
    expect((result.items[0] as any).code).toBe('CONFLICT');
    const sqlCalls = manager.query.mock.calls.map(([sql]) => sql as string);
    expect(sqlCalls.some((sql) => sql.includes('INSERT INTO public.user_profiles'))).toBe(false);
    expect(sqlCalls.some((sql) => sql.includes('INSERT INTO public.teachers'))).toBe(false);
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('teacher_replication_audit'),
      expect.arrayContaining([CORRELATION_ID, ACTOR_ID, LOCAL_ID]),
    );
  });

  it('clasifica candidatos sin exponer nombres ni correos', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([
        {
          localTeacherId: LOCAL_ID,
          localActive: true,
          userId: USER_ID,
          mwPanelTeacherId: null,
          userRole: 'teacher',
          userActive: true,
          profileId: null,
          teacherForUserId: null,
          linkedTeacherUserId: null,
        },
      ]),
    } as any;
    const service = new SecretariaTeacherReplicationService(dataSource);

    const statuses = await service.getStatuses();

    expect(statuses).toEqual([
      expect.objectContaining({
        localTeacherId: LOCAL_ID,
        state: 'ready',
        actionable: true,
        missingProfile: true,
      }),
    ]);
    expect(JSON.stringify(statuses)).not.toContain('email');
    expect(JSON.stringify(statuses)).not.toContain('fullName');
  });

  it('separa fichas ya sincronizadas de acciones pendientes en la previsualización', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([
        {
          localTeacherId: LOCAL_ID,
          localActive: true,
          userId: USER_ID,
          mwPanelTeacherId: MW_TEACHER_ID,
          userRole: 'teacher',
          userActive: true,
          profileId: '66666666-6666-4666-8666-666666666666',
          teacherForUserId: MW_TEACHER_ID,
          linkedTeacherUserId: USER_ID,
        },
      ]),
    } as any;
    const service = new SecretariaTeacherReplicationService(dataSource);

    const preview = await service.preview([LOCAL_ID], CORRELATION_ID);

    expect(preview.actionable).toBe(0);
    expect(preview.alreadyLinked).toBe(1);
    expect(preview.blocked).toBe(0);
  });

  it('devuelve un reintento seguro ante una carrera serializable', async () => {
    const dataSource = {
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn().mockRejectedValue({ code: '40001' }),
    } as any;
    const service = new SecretariaTeacherReplicationService(dataSource);

    const result: any = await service.reconcile(
      { teacherIds: [LOCAL_ID], correlationId: CORRELATION_ID },
      ACTOR_ID,
    );

    expect(result.succeeded).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.items[0]).toEqual(expect.objectContaining({
      ok: false,
      code: 'CONCURRENT_UPDATE',
    }));
  });
});

describe('SecretariaTeacherReplicationController authorization', () => {
  it('exige explícitamente el rol de administrador de MW Panel', () => {
    expect(Reflect.getMetadata('roles', SecretariaTeacherReplicationController)).toEqual([
      UserRole.ADMIN,
    ]);
  });
});
