import { Injectable, Logger, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, Between } from 'typeorm';
import { SubjectTaskRecord, SubjectTaskLevel } from '../entities/subject-task-record.entity';
import { SaveSubjectTaskDayDto } from '../dto/subject-task.dto';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { Student } from '../../students/entities/student.entity';
import { FamilyStudent } from '../../users/entities/family.entity';
import { Notification, NotificationType, NotificationStatus } from '../../communications/entities/notification.entity';
import { EmailService } from '../../communications/services/email.service';
import { EmailPriority } from '../../communications/entities/email-notification.entity';
import { FamilyAccessService } from '../../../common/family-access/family-access.service';
import { PUBLIC_PLATFORM_URL } from '../../../common/utils/platform-url';

@Injectable()
export class SubjectTasksService {
  private readonly logger = new Logger(SubjectTasksService.name);

  // Timer en memoria por alumno+asignatura+día — mismo mecanismo real que
  // HomeworkService.pendingNotifTimers (Deberes), NO un campo persistido.
  private readonly pendingNotifTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private static readonly NOTIFY_DELAY_MS = 5 * 60 * 1000;

  constructor(
    @InjectRepository(SubjectTaskRecord) private readonly repo: Repository<SubjectTaskRecord>,
    @InjectRepository(SubjectAssignment) private readonly assignmentRepo: Repository<SubjectAssignment>,
    @InjectRepository(Student) private readonly studentsRepo: Repository<Student>,
    @InjectRepository(FamilyStudent) private readonly familyStudentsRepo: Repository<FamilyStudent>,
    @InjectRepository(Notification) private readonly notificationsRepo: Repository<Notification>,
    private readonly emailService: EmailService,
    private readonly dataSource: DataSource,
    private readonly familyAccessService: FamilyAccessService,
  ) {}

  async getDay(subjectAssignmentId: string, date: string): Promise<Record<string, { level: string; notes: string | null }>> {
    const rows = await this.repo.find({ where: { subjectAssignmentId, date } as any });
    const map: Record<string, { level: string; notes: string | null }> = {};
    for (const r of rows) map[r.studentId] = { level: r.level, notes: r.notes };
    return map;
  }

  async saveDay(subjectAssignmentId: string, dto: SaveSubjectTaskDayDto): Promise<void> {
    for (const record of dto.records) {
      const existing = await this.repo.findOne({
        where: { subjectAssignmentId, studentId: record.studentId, date: dto.date } as any,
      });
      if (existing) {
        await this.repo.update(existing.id, { level: record.level, notes: record.notes ?? null });
      } else {
        await this.repo.save(
          this.repo.create({ subjectAssignmentId, studentId: record.studentId, date: dto.date, level: record.level, notes: record.notes ?? null }),
        );
      }
      this.scheduleNotificationIfNeeded(subjectAssignmentId, record.studentId, dto.date, record.level);
    }
  }

  // ==================== NOTIFICACIÓN (debounce de 5 min, mirror de Deberes real) ====================

  private scheduleNotificationIfNeeded(
    subjectAssignmentId: string,
    studentId: string,
    date: string,
    level: SubjectTaskLevel,
  ): void {
    const timerKey = `${studentId}_${subjectAssignmentId}_${date}`;

    const existingTimer = this.pendingNotifTimers.get(timerKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.pendingNotifTimers.delete(timerKey);
    }

    if (level !== 'roja') return;

    const timer = setTimeout(() => {
      this.pendingNotifTimers.delete(timerKey);
      this.repo.findOne({ where: { subjectAssignmentId, studentId, date } as any })
        .then((current) => {
          if (!current || current.level !== 'roja') {
            this.logger.log(`⏹ Notificación omitida — estado actual: ${current?.level ?? 'sin registro'} para ${timerKey}`);
            return;
          }
          return this.notifyFamilyRedTask(subjectAssignmentId, studentId, date);
        })
        .catch((err) => this.logger.warn(`⚠️ Error enviando notificación de tarea en rojo: ${err?.message}`));
    }, SubjectTasksService.NOTIFY_DELAY_MS);

    this.pendingNotifTimers.set(timerKey, timer);
    this.logger.log(`⏳ Notificación programada en 5 min — alumno ${studentId}, asignatura ${subjectAssignmentId}, día ${date}`);
  }

  private async notifyFamilyRedTask(subjectAssignmentId: string, studentId: string, date: string): Promise<void> {
    const student = await this.studentsRepo.findOne({ where: { id: studentId }, relations: ['user', 'user.profile'] });
    if (!student) return;

    const assignment = await this.assignmentRepo.findOne({ where: { id: subjectAssignmentId }, relations: ['subject'] });
    if (!assignment) return;

    const studentName = `${student.user?.profile?.firstName ?? ''} ${student.user?.profile?.lastName ?? ''}`.trim() || 'el alumno/a';
    const subjectName = assignment.subject?.name ?? 'la asignatura';
    const dateStr = new Date(date).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    const familyStudents = await this.familyStudentsRepo.find({
      where: { studentId },
      relations: ['family', 'family.primaryContact', 'family.secondaryContact'],
    });

    const emailsToNotify = new Map<string, string>(); // email -> userId
    const familyUserIds: string[] = [];
    for (const fs of familyStudents) {
      if (fs.family?.primaryContact?.email && fs.family.primaryContact.id) {
        emailsToNotify.set(fs.family.primaryContact.email, fs.family.primaryContact.id);
        familyUserIds.push(fs.family.primaryContact.id);
      }
      if (fs.family?.secondaryContact?.email && fs.family.secondaryContact.id) {
        emailsToNotify.set(fs.family.secondaryContact.email, fs.family.secondaryContact.id);
        familyUserIds.push(fs.family.secondaryContact.id);
      }
    }
    if (emailsToNotify.size === 0) {
      this.logger.warn(`⚠️ No se encontraron emails familiares para el alumno ${studentId}`);
      return;
    }

    const notifTitle = `😢 Tarea sin realizar — ${studentName}`;
    const notifContent = `El semáforo de ${subjectName} (${dateStr}) ha quedado en rojo para ${studentName}.`;

    for (const familyUserId of familyUserIds) {
      try {
        const notif = this.notificationsRepo.create({
          title: notifTitle,
          content: notifContent,
          type: NotificationType.ACADEMIC,
          status: NotificationStatus.UNREAD,
          userId: familyUserId,
          relatedStudentId: studentId,
          actionUrl: '/family/subject-tasks',
        });
        await this.notificationsRepo.save(notif);
      } catch (err) {
        this.logger.warn(`⚠️ Error creando notificación para familiar ${familyUserId}: ${err?.message}`);
      }
    }

    const htmlContent = this.buildRedTaskEmailHtml(studentName, subjectName, dateStr);
    const emailSubject = `😢 Tarea sin realizar — ${studentName}`;

    for (const [email, userId] of emailsToNotify) {
      try {
        await this.emailService.sendEmail({
          to: email,
          userId,
          subject: emailSubject,
          htmlContent,
          textContent: notifContent,
          priority: EmailPriority.NORMAL,
          triggerEvent: 'subject_task_red_alert',
          triggerResourceId: subjectAssignmentId,
          triggerResourceType: 'subject_task_record',
        });
        this.logger.log(`✅ Notificación de tarea en rojo enviada a ${email} para alumno ${studentName}`);
      } catch (err) {
        this.logger.warn(`⚠️ Error al enviar notificación a ${email}: ${err?.message}`);
      }
    }
  }

  private buildRedTaskEmailHtml(studentName: string, subjectName: string, dateStr: string): string {
    const currentDate = new Date().toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Tarea sin realizar - Mundo World School</title>
    <style>
        body { font-family: 'Segoe UI', 'Helvetica Neue', sans-serif; background-color: #f4f6f8; color: #2c3e50; margin: 0; padding: 40px 20px; }
        .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08); padding: 30px; }
        .header { text-align: center; border-bottom: 2px solid #e74c3c; padding-bottom: 20px; }
        .header h1 { font-size: 26px; color: #c0392b; margin: 10px 0; }
        .header p { font-size: 14px; color: #7f8c8d; }
        .alert-box { background-color: #fff3f3; border-left: 5px solid #e74c3c; padding: 20px; border-radius: 8px; margin: 30px 0; }
        .alert-box h3 { color: #c0392b; margin-top: 0; }
        .task-info { background-color: #f9fafb; border-radius: 10px; padding: 20px; margin-top: 20px; }
        .info-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #ecf0f1; }
        .info-row:last-child { border-bottom: none; }
        .label { font-weight: 600; color: #95a5a6; }
        .value { font-weight: 500; color: #2c3e50; }
        .status-badge { background-color: #e74c3c; color: white; padding: 4px 10px; border-radius: 15px; font-size: 12px; }
        .advice-box { background: #eafaf1; border-left: 4px solid #27ae60; border-radius: 0 8px 8px 0; padding: 15px 20px; margin-top: 25px; }
        .advice-box h4 { color: #1e8449; margin: 0 0 8px 0; font-size: 14px; }
        .advice-box ul { margin: 0; padding-left: 18px; color: #1e8449; font-size: 14px; line-height: 1.7; }
        .btn { display: inline-block; margin-top: 30px; padding: 12px 24px; background-color: #27ae60; color: #ffffff; text-decoration: none; font-weight: bold; border-radius: 6px; }
        .footer { text-align: center; margin-top: 40px; font-size: 12px; color: #7f8c8d; border-top: 1px solid #ecf0f1; padding-top: 20px; }
        .footer img { margin-top: 10px; width: 100px; opacity: 0.8; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <div style="font-size: 42px;">😢</div>
            <h1>Tarea sin realizar</h1>
            <p>Notificación del sistema educativo · Mundo World School</p>
        </div>

        <p>Estimada familia de <strong>${studentName}</strong>,</p>

        <div class="alert-box">
            <h3>🚨 Semáforo en rojo</h3>
            <p>La realización diaria de las tareas es fundamental para el aprendizaje y desarrollo de su hijo/a. Trabajar de forma constante y organizada ayuda a consolidar los conocimientos adquiridos en clase, desarrollar hábitos de estudio y mejorar el rendimiento académico. Le animamos a que refuerce en casa la importancia del esfuerzo diario.</p>
        </div>

        <div class="task-info">
            <h3>📝 Detalles</h3>
            <div class="info-row"><span class="label">👤 Estudiante:</span><span class="value">${studentName}</span></div>
            <div class="info-row"><span class="label">📚 Asignatura:</span><span class="value">${subjectName}</span></div>
            <div class="info-row"><span class="label">📅 Fecha:</span><span class="value">${dateStr}</span></div>
            <div class="info-row"><span class="label">Estado:</span><span class="value"><span class="status-badge">Sin realizar</span></span></div>
        </div>

        <div class="advice-box">
            <h4>💡 Recomendaciones</h4>
            <ul>
                <li>Hable con ${studentName} sobre la importancia de completar las tareas diarias</li>
                <li>Reserve un momento tranquilo en casa para hacer las actividades</li>
                <li>Si necesita apoyo, contacte con el profesorado a través de la plataforma</li>
                <li>El esfuerzo constante marca la diferencia en el progreso escolar</li>
            </ul>
        </div>

        <div style="text-align: center;">
            <a href="${PUBLIC_PLATFORM_URL}/family/subject-tasks" class="btn">🏠 Acceder al Portal Familiar</a>
        </div>

        <div class="footer">
            <p><strong>MW Panel – Mundo World School</strong><br>Este es un mensaje automático. Por favor, no responda a este correo.<br>Fecha de envío: ${currentDate}</p>
            <img src="${PUBLIC_PLATFORM_URL}/logo-MWSchool.png" alt="Logo Mundo World School">
        </div>
    </div>
</body>
</html>`;
  }

  // ==================== FAMILIA ====================

  async getFamilySubjects(studentId: string, userId: string): Promise<Array<{ id: string; name: string; teacherName: string }>> {
    const hasAccess = await this.familyAccessService.canFamilyAccessStudent(userId, studentId);
    if (!hasAccess) throw new ForbiddenException('No tienes acceso a este alumno');

    const rows = await this.dataSource.query(`
      SELECT DISTINCT sa.id, s.name AS subject_name, p."firstName", p."lastName"
      FROM subject_assignments sa
      INNER JOIN subject_assignment_class_groups sacg ON sacg."subjectAssignmentId" = sa.id
      INNER JOIN class_students cs ON cs."classId" = sacg."classGroupId"
      INNER JOIN subjects s ON s.id = sa."subjectId"
      INNER JOIN academic_years ay ON ay.id = sa."academicYearId"
      LEFT JOIN teachers t ON t.id = sa."teacherId"
      LEFT JOIN users u ON u.id = t."userId"
      LEFT JOIN user_profiles p ON p."userId" = u.id
      WHERE cs."studentId" = $1 AND ay."isCurrent" = true
      ORDER BY s.name
    `, [studentId]);

    return rows.map((r: any) => ({
      id: r.id,
      name: r.subject_name,
      teacherName: r.firstName ? `${r.firstName} ${r.lastName}` : 'Profesor',
    }));
  }

  async getFamilyHistory(
    studentId: string,
    subjectAssignmentId: string,
    userId: string,
    startDate: string,
    endDate: string,
  ): Promise<{ subjectName: string; records: Array<{ date: string; level: string; notes: string | null }> }> {
    const hasAccess = await this.familyAccessService.canFamilyAccessStudent(userId, studentId);
    if (!hasAccess) throw new ForbiddenException('No tienes acceso a este alumno');

    const assignment = await this.assignmentRepo.findOne({ where: { id: subjectAssignmentId }, relations: ['subject'] });
    if (!assignment) throw new NotFoundException('Asignatura no encontrada');

    const rows = await this.repo.find({
      where: { subjectAssignmentId, studentId, date: Between(startDate, endDate) } as any,
      order: { date: 'ASC' } as any,
    });

    return {
      subjectName: assignment.subject?.name ?? '',
      records: rows.map((r) => ({ date: r.date, level: r.level, notes: r.notes })),
    };
  }
}
