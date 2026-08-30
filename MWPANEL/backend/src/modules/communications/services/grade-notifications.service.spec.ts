import { GradeNotificationsService, RubricNotificationData } from './grade-notifications.service';

describe('GradeNotificationsService email rendering', () => {
  let service: GradeNotificationsService;

  beforeEach(() => {
    jest.useFakeTimers();
    service = new GradeNotificationsService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('escapa los textos introducidos por usuarios en el correo HTML de rúbricas', () => {
    const data: RubricNotificationData = {
      assessmentId: 'assessment',
      studentId: 'student',
      studentFullName: '<img src=x onerror=alert(1)>',
      subjectName: 'Lengua & Literatura',
      activityName: 'Actividad',
      rubricName: '<script>alert(1)</script>',
      totalScore: 8,
      maxPossibleScore: 10,
      percentage: 80,
      teacherName: 'Docente',
      comments: '<b>comentario</b>',
      isPassing: true,
      criteriaResults: [{
        criterionName: '<svg onload=alert(1)>',
        levelName: 'Bien & mejor',
        score: 8,
        weight: 1,
      }],
      assessmentDate: '2026-07-29',
    };

    const html = (service as any).generateRubricNotificationHTML(
      { recipientName: '<Admin>', assessmentDate: '29/07/2026' },
      data,
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<svg onload');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Lengua &amp; Literatura');
  });

  it('usa la plantilla exacta de la automatización y cuenta solo el correo encolado', async () => {
    const family = {
      primaryContact: {
        isActive: true,
        email: 'familia@example.test',
        profile: { firstName: 'Ana', lastName: 'Familia' },
      },
    };
    const automationService = {
      getAutomationsByEvent: jest.fn().mockResolvedValue([{ id: 'automation-1', templateId: 'template-1' }]),
      incrementEmailsSent: jest.fn().mockResolvedValue(undefined),
    };
    const emailService = { sendEmail: jest.fn().mockResolvedValue({ id: 'email-1' }) };
    service = new GradeNotificationsService(
      {} as any,
      { find: jest.fn().mockResolvedValue([{ family }]) } as any,
      automationService as any,
      emailService as any,
    );

    await service.notifyGradeCreated({
      gradeId: 'grade-1', studentId: 'student-1', studentFullName: 'Alumno Uno',
      subjectName: 'Lengua', activityName: 'Redacción', gradeValue: 75,
      gradeScale: 100, passingThreshold: 50, teacherName: 'Docente',
      isPassing: true, achievementLevel: 'Notable', period: 'Primera evaluación',
      gradeDate: '2026-07-29',
    });

    expect(emailService.sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'familia@example.test',
      templateId: 'template-1',
      templateData: expect.objectContaining({ gradeValue: '75', gradeScale: '100' }),
    }));
    expect(automationService.incrementEmailsSent).toHaveBeenCalledWith('automation-1');
  });

  it('no cuenta ni marca como enviada una notificación que no pudo encolarse', async () => {
    const family = {
      primaryContact: {
        isActive: true,
        email: 'familia@example.test',
        profile: { firstName: 'Ana', lastName: 'Familia' },
      },
    };
    const automationService = {
      getAutomationsByEvent: jest.fn().mockResolvedValue([{ id: 'automation-1', templateId: 'template-1' }]),
      incrementEmailsSent: jest.fn(),
    };
    const emailService = { sendEmail: jest.fn().mockRejectedValue(new Error('queue unavailable')) };
    service = new GradeNotificationsService(
      {} as any,
      { find: jest.fn().mockResolvedValue([{ family }]) } as any,
      automationService as any,
      emailService as any,
    );

    await service.notifyGradeCreated({
      gradeId: 'grade-failed', studentId: 'student-1', studentFullName: 'Alumno Uno',
      subjectName: 'Lengua', activityName: 'Redacción', gradeValue: 40,
      gradeScale: 100, passingThreshold: 50, teacherName: 'Docente',
      isPassing: false, achievementLevel: 'Insuficiente', period: 'Primera evaluación',
      gradeDate: '2026-07-29',
    });

    expect(automationService.incrementEmailsSent).not.toHaveBeenCalled();
    expect((service as any).sentNotifications.size).toBe(0);
  });
});
