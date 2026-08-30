import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CurrentAcademicYearService } from '../../academic-years/current-academic-year.service';
import { Task, TaskStatus, TaskType } from '../../tasks/entities/task.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';

export interface TeacherTodoItem {
  task_id: string;
  title: string;
  taskType: TaskType;
  dueDate: Date | null;
  courseId: string | null;
  courseName: string;
  subjectName: string;
  pendingSubmissions: number;
  toGradeSubmissions: number;
  gradedSubmissions: number;
  totalSubmissions: number;
  isOverdue: boolean;
  hoursUntilDue: number | null;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  alertBadge: 'red' | 'amber' | 'none';
}

export interface TeacherTodoSummary {
  totalPending: number;
  urgentCount: number;
  overdueCount: number;
  items: TeacherTodoItem[];
}

export interface TodoFilters {
  courseId?: string;
  taskType?: TaskType;
  status?: 'pending' | 'to_grade' | 'graded' | 'overdue';
  priority?: 'urgent' | 'high' | 'medium' | 'low';
  showUrgentOnly?: boolean;
}

@Injectable()
export class TeacherTodoService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    @InjectRepository(SubjectAssignment)
    private readonly subjectAssignmentRepository: Repository<SubjectAssignment>,
    private readonly currentAcademicYear: CurrentAcademicYearService,
  ) {}

  async getTeacherTodo(teacherId: string, filters: TodoFilters = {}): Promise<TeacherTodoSummary> {
    const academicYearId = await this.currentAcademicYear.getCurrentId();
    if (!academicYearId) return this.emptySummary();

    const query = this.tasksRepository
      .createQueryBuilder('task')
      .leftJoin('task.subjectAssignment', 'assignment')
      .leftJoin('assignment.subject', 'subject')
      .leftJoin('subject.course', 'course')
      .leftJoin('task.submissions', 'submission', 'submission.isActive = true')
      .select('task.id', 'task_id')
      .addSelect('task.title', 'title')
      .addSelect('task.taskType', 'taskType')
      .addSelect('task.dueDate', 'dueDate')
      .addSelect('course.id', 'courseId')
      .addSelect('course.name', 'courseName')
      .addSelect('subject.name', 'subjectName')
      .addSelect('COUNT(submission.id)', 'totalSubmissions')
      .addSelect('COUNT(submission.id) FILTER (WHERE submission."submittedAt" IS NULL)', 'pendingSubmissions')
      .addSelect('COUNT(submission.id) FILTER (WHERE submission."submittedAt" IS NOT NULL AND submission."isGraded" = false)', 'toGradeSubmissions')
      .addSelect('COUNT(submission.id) FILTER (WHERE submission."isGraded" = true)', 'gradedSubmissions')
      .where('task.teacherId = :teacherId', { teacherId })
      .andWhere('task.academicYearId = :academicYearId', { academicYearId })
      .andWhere('task.isActive = true')
      .andWhere('task.isReviewedByTeacher = false')
      .andWhere('task.status = :status', { status: TaskStatus.PUBLISHED })
      .groupBy('task.id')
      .addGroupBy('course.id')
      .addGroupBy('subject.id')
      .orderBy('task.dueDate', 'ASC', 'NULLS LAST');

    if (filters.courseId) query.andWhere('course.id = :courseId', { courseId: filters.courseId });
    if (filters.taskType) query.andWhere('task.taskType = :taskType', { taskType: filters.taskType });

    const rows = await query.getRawMany();
    const allItems = rows.map((row) => this.toTodoItem(row));
    const items = allItems.filter((item) => this.matchesFilters(item, filters));

    return {
      totalPending: allItems.reduce(
        (sum, item) => sum + item.pendingSubmissions + item.toGradeSubmissions,
        0,
      ),
      urgentCount: allItems.filter((item) => item.priority === 'urgent').length,
      overdueCount: allItems.filter((item) => item.isOverdue).length,
      items,
    };
  }

  async markTasksAsReviewed(teacherId: string, taskIds: string[]): Promise<{ updated: number }> {
    const academicYearId = await this.currentAcademicYear.getCurrentId();
    if (!academicYearId || taskIds.length === 0) return { updated: 0 };

    const result = await this.tasksRepository
      .createQueryBuilder()
      .update(Task)
      .set({ isReviewedByTeacher: true })
      .where('id IN (:...taskIds)', { taskIds })
      .andWhere('teacherId = :teacherId', { teacherId })
      .andWhere('academicYearId = :academicYearId', { academicYearId })
      .andWhere('isActive = true')
      .execute();

    return { updated: result.affected ?? 0 };
  }

  async getQuickStats(teacherId: string): Promise<Omit<TeacherTodoSummary, 'items'>> {
    const { totalPending, urgentCount, overdueCount } = await this.getTeacherTodo(teacherId);
    return { totalPending, urgentCount, overdueCount };
  }

  async updateOverdueTasks(): Promise<{ updated: number }> {
    const academicYearId = await this.currentAcademicYear.getCurrentId();
    if (!academicYearId) return { updated: 0 };
    const count = await this.tasksRepository
      .createQueryBuilder('task')
      .where('task.academicYearId = :academicYearId', { academicYearId })
      .andWhere('task.dueDate < NOW()')
      .andWhere('task.status = :status', { status: TaskStatus.PUBLISHED })
      .andWhere('task.isActive = true')
      .getCount();
    return { updated: count };
  }

  async getTeacherCourses(teacherId: string): Promise<Array<{ id: string; name: string }>> {
    const academicYearId = await this.currentAcademicYear.getCurrentId();
    if (!academicYearId) return [];
    const rows = await this.subjectAssignmentRepository
      .createQueryBuilder('assignment')
      .innerJoin('assignment.subject', 'subject')
      .innerJoin('subject.course', 'course')
      .select('course.id', 'id')
      .addSelect('course.name', 'name')
      .where('assignment.teacherId = :teacherId', { teacherId })
      .andWhere('assignment.academicYearId = :academicYearId', { academicYearId })
      .groupBy('course.id')
      .addGroupBy('course.name')
      .orderBy('course.name', 'ASC')
      .getRawMany();
    return rows.map((row) => ({ id: row.id, name: row.name }));
  }

  private toTodoItem(row: Record<string, unknown>): TeacherTodoItem {
    const dueDate = row.dueDate ? new Date(String(row.dueDate)) : null;
    const hoursUntilDue = dueDate
      ? Math.floor((dueDate.getTime() - Date.now()) / 3_600_000)
      : null;
    const pendingSubmissions = Number(row.pendingSubmissions) || 0;
    const toGradeSubmissions = Number(row.toGradeSubmissions) || 0;
    const pendingCount = pendingSubmissions + toGradeSubmissions;
    const isOverdue = hoursUntilDue !== null && hoursUntilDue < 0;
    let priority: TeacherTodoItem['priority'] = pendingCount > 0 ? 'medium' : 'low';
    let alertBadge: TeacherTodoItem['alertBadge'] = 'none';
    if (isOverdue && pendingCount > 0) {
      priority = 'urgent';
      alertBadge = 'red';
    } else if (hoursUntilDue !== null && hoursUntilDue <= 48 && pendingCount > 0) {
      priority = 'high';
      alertBadge = 'amber';
    }
    return {
      task_id: String(row.task_id),
      title: String(row.title || 'Sin título'),
      taskType: row.taskType as TaskType,
      dueDate,
      courseId: row.courseId ? String(row.courseId) : null,
      courseName: String(row.courseName || 'Sin curso'),
      subjectName: String(row.subjectName || 'Sin asignatura'),
      pendingSubmissions,
      toGradeSubmissions,
      gradedSubmissions: Number(row.gradedSubmissions) || 0,
      totalSubmissions: Number(row.totalSubmissions) || 0,
      isOverdue,
      hoursUntilDue,
      priority,
      alertBadge,
    };
  }

  private matchesFilters(item: TeacherTodoItem, filters: TodoFilters): boolean {
    if (filters.status === 'pending' && item.pendingSubmissions === 0) return false;
    if (filters.status === 'to_grade' && item.toGradeSubmissions === 0) return false;
    if (filters.status === 'graded' && !(item.gradedSubmissions > 0 && item.pendingSubmissions === 0 && item.toGradeSubmissions === 0)) return false;
    if (filters.status === 'overdue' && !item.isOverdue) return false;
    if (filters.priority && item.priority !== filters.priority) return false;
    if (filters.showUrgentOnly && item.priority !== 'urgent') return false;
    return true;
  }

  private emptySummary(): TeacherTodoSummary {
    return { totalPending: 0, urgentCount: 0, overdueCount: 0, items: [] };
  }
}
