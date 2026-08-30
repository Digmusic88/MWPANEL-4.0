import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { TaskAttachment } from '../entities/task-attachment.entity';
import { AttachmentComment } from '../entities/attachment-comment.entity';
import { Task } from '../../tasks/entities/task.entity';
import { Activity } from '../../activities/entities/activity.entity';
import { User } from '../../users/entities/user.entity';
import { FamilyAccessService } from '../../../common/family-access/family-access.service';
import { Student } from '../../students/entities/student.entity';

@Injectable()
export class AttachmentPermissionGuard implements CanActivate {
  constructor(
    @InjectRepository(TaskAttachment)
    private attachmentsRepository: Repository<TaskAttachment>,
    @InjectRepository(AttachmentComment)
    private commentsRepository: Repository<AttachmentComment>,
    @InjectRepository(Task)
    private tasksRepository: Repository<Task>,
    @InjectRepository(Activity)
    private activitiesRepository: Repository<Activity>,
    @InjectRepository(Student)
    private studentsRepository: Repository<Student>,
    private readonly familyAccess: FamilyAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user: User = request.user;
    const method = request.method;
    const params = request.params;
    const body = request.body;

    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    // Admin can do everything
    if (user.role === 'admin') {
      return true;
    }

    // Check permissions based on endpoint and method
    const endpoint = this.getEndpointType(request.route?.path || request.url, method);

    switch (endpoint) {
      case 'upload':
        return this.canUpload(user, body);
      case 'view':
        return this.canView(user, params.id || params.taskId);
      case 'update':
        return this.canUpdate(user, params.id);
      case 'delete':
        return this.canDelete(user, params.id);
      case 'download':
        return this.canDownload(user, params.id);
      case 'comment':
        return this.canComment(user, params.id);
      case 'folders':
        return this.canViewFolders(user, params.taskId);
      default:
        return this.canView(user, params.id || params.taskId);
    }
  }

  private getEndpointType(path: string, method: string): string {
    if (path.includes('/upload')) return 'upload';
    if (path.includes('/download')) return 'download';
    if (path.includes('/comments')) return 'comment';
    if (path.includes('/folders')) return 'folders';
    if (path.includes('/restore')) return 'update';
    
    if (method === 'POST') return 'upload';
    if (method === 'PATCH' || method === 'PUT') return 'update';
    if (method === 'DELETE') return 'delete';
    
    return 'view';
  }

  private async canUpload(user: User, body: any): Promise<boolean> {
    const { taskId, activityId } = body;

    if (!taskId) {
      throw new ForbiddenException('Task ID is required');
    }

    // Check if user has access to the task
    const hasTaskAccess = await this.hasTaskAccess(user, taskId);
    if (!hasTaskAccess) {
      throw new ForbiddenException('No access to this task');
    }

    // Students can upload submissions
    if (user.role === 'student') {
      return this.isStudentInTask(user.id, taskId);
    }

    // Teachers can upload if they teach the class
    if (user.role === 'teacher') {
      return this.isTeacherOfTask(user.id, taskId);
    }

    // Families cannot upload
    if (user.role === 'family') {
      return false;
    }

    return false;
  }

  private async canView(user: User, resourceId: string): Promise<boolean> {
    if (!resourceId) {
      throw new ForbiddenException('Resource ID is required');
    }

    // If it's a task ID (folders endpoint), check task access
    if (resourceId.length === 36) { // UUID length
      const task = await this.tasksRepository.findOne({
        where: { id: resourceId },
      });
      
      if (task) {
        return this.hasTaskAccess(user, resourceId);
      }
    }

    // Otherwise, it's an attachment ID
    const attachment = await this.attachmentsRepository.findOne({
      where: { id: resourceId },
      relations: ['task', 'uploadedBy'],
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    return this.hasAttachmentAccess(user, attachment);
  }

  private async canUpdate(user: User, attachmentId: string): Promise<boolean> {
    const attachment = await this.attachmentsRepository.findOne({
      where: { id: attachmentId },
      relations: ['task', 'uploadedBy'],
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    // Users can only update their own attachments
    if (attachment.uploadedById === user.id) {
      return true;
    }

    // Teachers can update attachments in their tasks
    if (user.role === 'teacher') {
      return this.isTeacherOfTask(user.id, attachment.taskId);
    }

    return false;
  }

  private async canDelete(user: User, attachmentId: string): Promise<boolean> {
    const attachment = await this.attachmentsRepository.findOne({
      where: { id: attachmentId },
      relations: ['task', 'uploadedBy'],
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    // Users can only delete their own attachments
    if (attachment.uploadedById === user.id) {
      return true;
    }

    // Teachers can delete attachments in their tasks
    if (user.role === 'teacher') {
      return this.isTeacherOfTask(user.id, attachment.taskId);
    }

    return false;
  }

  private async canDownload(user: User, attachmentId: string): Promise<boolean> {
    const attachment = await this.attachmentsRepository.findOne({
      where: { id: attachmentId },
      relations: ['task', 'uploadedBy'],
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    return this.hasAttachmentAccess(user, attachment);
  }

  private async canComment(user: User, attachmentId: string): Promise<boolean> {
    const attachment = await this.attachmentsRepository.findOne({
      where: { id: attachmentId },
      relations: ['task'],
    });

    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }

    // Students and teachers can comment, families cannot
    if (user.role === 'family') {
      return false;
    }

    return this.hasTaskAccess(user, attachment.taskId);
  }

  private async canViewFolders(user: User, taskId: string): Promise<boolean> {
    return this.hasTaskAccess(user, taskId);
  }

  private async hasTaskAccess(user: User, taskId: string): Promise<boolean> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId },
      relations: [
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.classGroups',
        'subjectAssignment.classGroups.students',
        'subjectAssignment.classGroups.students.user',
        'subjectAssignment.students',
        'subjectAssignment.students.user',
        'activity',
        'activity.subjectAssignment',
        'activity.subjectAssignment.classGroup',
        'activity.subjectAssignment.classGroup.students',
      ],
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    switch (user.role) {
      case 'teacher':
        return this.isTeacherOfTask(user.id, taskId);
      case 'student':
        return this.isStudentInTask(user.id, taskId);
      case 'family':
        return this.isFamilyOfStudentInTask(user.id, taskId);
      default:
        return false;
    }
  }

  private async hasAttachmentAccess(
    user: User,
    attachment: TaskAttachment,
  ): Promise<boolean> {
    // Check task access first
    const hasTaskAccess = await this.hasTaskAccess(user, attachment.taskId);
    if (!hasTaskAccess) {
      return false;
    }

    // Additional checks based on attachment type
    if (attachment.metadata?.isStudentSubmission) {
      // Student submissions can be viewed by:
      // - The student who uploaded it
      // - Teachers of the class
      // - Family members of the student
      if (user.role === 'student' && attachment.uploadedById === user.id) {
        return true;
      }
      
      if (user.role === 'teacher') {
        return this.isTeacherOfTask(user.id, attachment.taskId);
      }
      
      if (user.role === 'family') {
        return this.isFamilyOfStudent(user.id, attachment.uploadedById);
      }
    }

    if (attachment.metadata?.isTeacherMaterial) {
      // Teacher materials can be viewed by all users with task access
      return true;
    }

    // Default: allow access if user has task access
    return true;
  }

  private async isTeacherOfTask(teacherId: string, taskId: string): Promise<boolean> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId },
      relations: ['teacher', 'teacher.user', 'subjectAssignment', 'subjectAssignment.teacher', 'subjectAssignment.teacher.user'],
    });

    return task?.teacher?.user?.id === teacherId
      || task?.subjectAssignment?.teacher?.user?.id === teacherId;
  }

  private async isStudentInTask(studentId: string, taskId: string): Promise<boolean> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId },
      relations: [
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroup.students.user',
        'subjectAssignment.classGroups',
        'subjectAssignment.classGroups.students',
        'subjectAssignment.classGroups.students.user',
        'subjectAssignment.students',
        'subjectAssignment.students.user',
      ],
    });

    return this.getTaskStudents(task).some((student) => student.user?.id === studentId);
  }

  private async isFamilyOfStudentInTask(
    familyId: string,
    taskId: string,
  ): Promise<boolean> {
    const task = await this.tasksRepository.findOne({
      where: { id: taskId },
      relations: [
        'subjectAssignment',
        'subjectAssignment.classGroup',
        'subjectAssignment.classGroup.students',
        'subjectAssignment.classGroups',
        'subjectAssignment.classGroups.students',
        'subjectAssignment.students',
      ],
    });
    if (!task?.visibleToFamilies) return false;

    const accessChecks = this.getTaskStudents(task).map((student) =>
      this.familyAccess.canFamilyAccessStudent(familyId, student.id),
    );
    return (await Promise.all(accessChecks)).some(Boolean);
  }

  private async isFamilyOfStudent(
    familyId: string,
    studentId: string,
  ): Promise<boolean> {
    const student = await this.findStudentByUserId(studentId);
    return student
      ? this.familyAccess.canFamilyAccessStudent(familyId, student.id)
      : false;
  }

  private getTaskStudents(task: Task | null): Student[] {
    if (!task?.subjectAssignment) return [];
    const assignment = task.subjectAssignment;
    const students = [
      ...(assignment.classGroup?.students || []),
      ...(assignment.classGroups || []).flatMap((group) => group.students || []),
      ...(assignment.students || []),
    ];
    return [...new Map(students.map((student) => [student.id, student])).values()];
  }

  private async findStudentByUserId(userId: string): Promise<Student | undefined> {
    const student = await this.studentsRepository.findOne({
      where: { user: { id: userId } },
      relations: ['user'],
    });
    return student || undefined;
  }
}
