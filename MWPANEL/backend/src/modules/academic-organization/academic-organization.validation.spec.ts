import { academicOrganizationValidationPipe } from './academic-organization.controller';
import {
  BulkMembershipPreviewDto,
  ConfirmPrimaryTeacherChangeDto,
  PreviewPrimaryTeacherChangeDto,
  TeachingAssignmentLifecycleDto,
} from './dto/academic-lifecycle.dto';
import {
  CreateAcademicClassDto,
  CreateAcademicSessionDto,
  CreateScheduleExceptionDto,
  CreateTeachingAssignmentDto,
  CreateTeachingGroupDto,
  SessionImpactDto,
} from './dto/academic-organization.dto';
import {
  AcademicRecurrenceType,
  ScheduleExceptionType,
  TeachingAssignmentStatus,
} from './academic-organization.types';

describe('AcademicOrganizationController strict validation', () => {
  const creationDtos = [
    {
      label: 'asignación',
      metatype: CreateTeachingAssignmentDto,
      payload: {
        academicYearId: '11111111-1111-4111-8111-111111111111',
        subjectId: '22222222-2222-4222-8222-222222222222',
        teacherId: '33333333-3333-4333-8333-333333333333',
        validFrom: '2026-09-01',
        validTo: '2027-06-30',
      },
    },
    {
      label: 'grupo',
      metatype: CreateTeachingGroupDto,
      payload: {
        teachingAssignmentId: '11111111-1111-4111-8111-111111111111',
        name: 'Matemáticas A',
        baseClassGroupIds: [],
        validFrom: '2026-09-01',
        validTo: '2027-06-30',
      },
    },
    {
      label: 'clase atómica',
      metatype: CreateAcademicClassDto,
      payload: {
        academicYearId: '11111111-1111-4111-8111-111111111111',
        subjectId: '22222222-2222-4222-8222-222222222222',
        teacherId: '33333333-3333-4333-8333-333333333333',
        baseClassGroupIds: ['44444444-4444-4444-8444-444444444444'],
        groupName: 'Matemáticas A',
        classroomId: '55555555-5555-4555-8555-555555555555',
        startTime: '09:00',
        endTime: '10:00',
        dayOfWeek: 1,
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        recurrenceType: AcademicRecurrenceType.WEEKLY,
      },
    },
    {
      label: 'sesión',
      metatype: CreateAcademicSessionDto,
      payload: {
        subjectAssignmentId: '11111111-1111-4111-8111-111111111111',
        academicYearId: '22222222-2222-4222-8222-222222222222',
        classroomId: '33333333-3333-4333-8333-333333333333',
        startTime: '09:00',
        endTime: '10:00',
        dayOfWeek: 1,
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        recurrenceType: AcademicRecurrenceType.WEEKLY,
        previewHash: 'a'.repeat(64),
        expectedGroupVersion: 1,
      },
    },
  ];

  it.each(creationDtos)(
    'recorta el motivo antes de validar y transformar una $label',
    async ({ metatype, payload }) => {
      const result = await academicOrganizationValidationPipe.transform(
        {
          ...payload,
          reason: '  Alta ordinaria suficientemente descrita  ',
        },
        { type: 'body', metatype }
      );

      expect(result.reason).toBe('Alta ordinaria suficientemente descrita');
    }
  );

  it('valida y normaliza entre 1 y 20 sesiones en el alta atómica', async () => {
    const atomicPayload = creationDtos.find(
      item => item.metatype === CreateAcademicClassDto
    )!.payload;
    const result = await academicOrganizationValidationPipe.transform(
      {
        ...atomicPayload,
        classroomId: undefined,
        startTime: undefined,
        endTime: undefined,
        dayOfWeek: undefined,
        sessions: [
          {
            classroomId: '55555555-5555-4555-8555-555555555555',
            startTime: '09:05',
            endTime: '09:50',
            dayOfWeek: 1,
          },
          {
            classroomId: '66666666-6666-4666-8666-666666666666',
            startTime: '10:00',
            endTime: '10:40',
            dayOfWeek: 3,
          },
        ],
        reason: 'Alta atómica con dos sesiones semanales configuradas',
      },
      { type: 'body', metatype: CreateAcademicClassDto }
    );

    expect(result.sessions).toHaveLength(2);
    expect(result.sessions[0]).toEqual(
      expect.objectContaining({ startTime: '09:05:00', endTime: '09:50:00' })
    );
  });

  it('rechaza más de 20 sesiones en el alta atómica', async () => {
    const atomicPayload = creationDtos.find(
      item => item.metatype === CreateAcademicClassDto
    )!.payload;
    await expect(
      academicOrganizationValidationPipe.transform(
        {
          ...atomicPayload,
          sessions: Array.from({ length: 21 }, (_, index) => ({
            classroomId: '55555555-5555-4555-8555-555555555555',
            startTime: '09:00',
            endTime: '09:45',
            dayOfWeek: (index % 5) + 1,
          })),
          reason: 'Alta atómica deliberadamente fuera del límite permitido',
        },
        { type: 'body', metatype: CreateAcademicClassDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each(creationDtos)(
    'rechaza el motivo vacío tras recortarlo al crear una $label',
    async ({ metatype, payload }) => {
      await expect(
        academicOrganizationValidationPipe.transform(
          { ...payload, reason: '            ' },
          { type: 'body', metatype }
        )
      ).rejects.toMatchObject({ status: 400 });
    }
  );

  it.each([
    TeachingAssignmentStatus.SUSPENDED,
    TeachingAssignmentStatus.ENDED,
    TeachingAssignmentStatus.ARCHIVED,
  ])('rechaza crear una asignación directamente como %s', async status => {
    await expect(
      academicOrganizationValidationPipe.transform(
        {
          ...creationDtos[0].payload,
          status,
          reason: 'Alta ordinaria suficientemente descrita',
        },
        { type: 'body', metatype: CreateTeachingAssignmentDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each([TeachingAssignmentStatus.DRAFT, TeachingAssignmentStatus.ACTIVE])(
    'acepta crear una asignación con estado inicial %s',
    async status => {
      const result = await academicOrganizationValidationPipe.transform(
        {
          ...creationDtos[0].payload,
          status,
          reason: 'Alta ordinaria suficientemente descrita',
        },
        { type: 'body', metatype: CreateTeachingAssignmentDto }
      );
      expect(result.status).toBe(status);
    }
  );

  it('rechaza comandos versionados sin motivo obligatorio', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        { expectedVersion: 1 },
        { type: 'body', metatype: TeachingAssignmentLifecycleDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rechaza previsualizaciones batch sin la lista obligatoria de alumnos', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        { effectiveFrom: '2026-09-01' },
        { type: 'body', metatype: BulkMembershipPreviewDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rechaza propiedades no declaradas en lugar de descartarlas silenciosamente', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        {
          expectedVersion: 1,
          reason: 'Cambio administrativo suficientemente motivado',
          legacyWriter: true,
        },
        { type: 'body', metatype: TeachingAssignmentLifecycleDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('valida la asignación y la fecha obligatorias de la previsualización de profesor principal', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        { effectiveFrom: '2026-09-01' },
        { type: 'body', metatype: PreviewPrimaryTeacherChangeDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('exige un hash SHA-256 válido al confirmar el profesor principal', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        {
          targetTeachingAssignmentId: '11111111-1111-4111-8111-111111111111',
          effectiveFrom: '2026-09-01',
          expectedVersion: 1,
          previewHash: 'hash-no-valido',
          reason: 'Cambio administrativo suficientemente motivado',
        },
        { type: 'body', metatype: ConfirmPrimaryTeacherChangeDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('acepta una sesión sin franja legacy y normaliza HH:mm a HH:mm:ss', async () => {
    const result = await academicOrganizationValidationPipe.transform(
      {
        subjectAssignmentId: '11111111-1111-4111-8111-111111111111',
        academicYearId: '22222222-2222-4222-8222-222222222222',
        classroomId: '33333333-3333-4333-8333-333333333333',
        startTime: '08:05',
        endTime: '08:45',
        dayOfWeek: 1,
        startDate: '2026-09-01',
        endDate: '2027-06-30',
        recurrenceType: AcademicRecurrenceType.WEEKLY,
      },
      { type: 'body', metatype: SessionImpactDto }
    );
    expect(result).toEqual(
      expect.objectContaining({
        startTime: '08:05:00',
        endTime: '08:45:00',
      })
    );
  });

  it('rechaza segundos no nulos en el contrato público', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        {
          subjectAssignmentId: '11111111-1111-4111-8111-111111111111',
          academicYearId: '22222222-2222-4222-8222-222222222222',
          classroomId: '33333333-3333-4333-8333-333333333333',
          startTime: '08:05:30',
          endTime: '08:45:30',
          dayOfWeek: 1,
          startDate: '2026-09-01',
          endDate: '2027-06-30',
          recurrenceType: AcademicRecurrenceType.WEEKLY,
        },
        { type: 'body', metatype: SessionImpactDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('rechaza que el cliente elija una sesión a excluir al confirmar un alta', async () => {
    await expect(
      academicOrganizationValidationPipe.transform(
        {
          subjectAssignmentId: '11111111-1111-4111-8111-111111111111',
          academicYearId: '22222222-2222-4222-8222-222222222222',
          classroomId: '33333333-3333-4333-8333-333333333333',
          startTime: '08:05',
          endTime: '08:45',
          dayOfWeek: 1,
          startDate: '2026-09-01',
          endDate: '2027-06-30',
          recurrenceType: AcademicRecurrenceType.WEEKLY,
          excludeSessionId: '44444444-4444-4444-8444-444444444444',
          expectedGroupVersion: 1,
          previewHash: 'a'.repeat(64),
          reason: 'Creación administrativa revisada y justificada',
        },
        { type: 'body', metatype: CreateAcademicSessionDto }
      )
    ).rejects.toMatchObject({ status: 400 });
  });

  it('normaliza las horas alternativas de una excepción', async () => {
    const result = await academicOrganizationValidationPipe.transform(
      {
        exceptionDate: '2026-09-08',
        type: ScheduleExceptionType.RESCHEDULE,
        replacementDate: '2026-09-09',
        replacementStartTime: '10:05',
        replacementEndTime: '10:50',
        reason: 'Reprogramación administrativa suficientemente motivada',
      },
      { type: 'body', metatype: CreateScheduleExceptionDto }
    );
    expect(result).toEqual(
      expect.objectContaining({
        replacementStartTime: '10:05:00',
        replacementEndTime: '10:50:00',
      })
    );
  });
});
