import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { User, UserRole } from '../users/entities/user.entity';
import { Student } from '../students/entities/student.entity';
import { Teacher } from '../teachers/entities/teacher.entity';
import { Family } from '../users/entities/family.entity';
import { Subject } from '../students/entities/subject.entity';
import { ClassGroup } from '../students/entities/class-group.entity';
import { Message } from '../communications/entities/message.entity';
import { Activity } from '../activities/entities/activity.entity';
import * as bcrypt from 'bcrypt';
import { readFileSync, statfsSync } from 'fs';
import { uptime } from 'os';
import { DashboardService } from '../dashboard/dashboard.service';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    @InjectRepository(Teacher)
    private readonly teacherRepository: Repository<Teacher>,
    @InjectRepository(Family)
    private readonly familyRepository: Repository<Family>,
    @InjectRepository(Subject)
    private readonly subjectRepository: Repository<Subject>,
    @InjectRepository(ClassGroup)
    private readonly classGroupRepository: Repository<ClassGroup>,
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
    @InjectRepository(Activity)
    private readonly activityRepository: Repository<Activity>,
    private readonly dashboardService: DashboardService,
  ) {}

  async resetUserPassword(userId: string, newPassword: string): Promise<User> {
    // Find user by ID
    const user = await this.userRepository.findOne({ 
      where: { id: userId },
      relations: ['profile']
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    // Validate password
    if (!newPassword || newPassword.trim().length < 6) {
      throw new BadRequestException('Password must be at least 6 characters long');
    }

    try {
      // Hash the new password
      const hashedPassword = await bcrypt.hash(newPassword.trim(), 10);

      // Update user password directly
      user.passwordHash = hashedPassword;
      user.updatedAt = new Date();
      user.isPasswordTemporary = false; // Reset temporary password flag
      
      // Save user with new password
      const savedUser = await this.userRepository.save(user);

      // Verify the password was saved correctly
      const verifyUser = await this.userRepository.findOne({ 
        where: { id: userId },
        select: ['id', 'email', 'passwordHash', 'updatedAt']
      });
      
      // Test the new password
      const isPasswordValid = await bcrypt.compare(newPassword.trim(), verifyUser.passwordHash);
      if (!isPasswordValid) {
        throw new BadRequestException('Password was not saved correctly');
      }

      return savedUser;
    } catch (error) {
      console.error('❌ ADMIN SERVICE - Error during password reset:', error);
      throw error;
    }
  }

  async getSystemStats(adminUserId: string) {
    try {
      const academicStats = await this.dashboardService.getStats(adminUserId);
      const [
        totalUsers,
        totalFamilies,
        totalMessages,
        totalActivities,
        activeUsers24h
      ] = await Promise.all([
        this.userRepository.count({ where: { isActive: true } }),
        this.familyRepository.createQueryBuilder('family')
          .leftJoin('family.primaryContact', 'primaryContact')
          .leftJoin('family.secondaryContact', 'secondaryContact')
          .where('primaryContact.isActive = true OR secondaryContact.isActive = true')
          .getCount(),
        this.messageRepository.createQueryBuilder('message')
          .where('message.isDeleted = false')
          .getCount(),
        this.activityRepository.createQueryBuilder('activity')
          .where('activity.isActive = true')
          .andWhere('activity.academicYearId = (SELECT id FROM academic_years WHERE "isCurrent" = true AND "isArchived" = false LIMIT 1)')
          .getCount(),
        this.userRepository.count({
          where: {
            isActive: true,
            lastLoginAt: MoreThan(new Date(Date.now() - 24 * 60 * 60 * 1000)),
          }
        })
      ]);

      const fsStats = statfsSync('/');
      const storageTotal = Number(fsStats.blocks) * Number(fsStats.bsize) / (1024 ** 3);
      const storageFree = Number(fsStats.bavail) * Number(fsStats.bsize) / (1024 ** 3);
      const uptimeSeconds = Math.floor(uptime());
      const uptimeDays = Math.floor(uptimeSeconds / 86400);
      const uptimeHours = Math.floor((uptimeSeconds % 86400) / 3600);
      let lastBackup: string | null = null;
      for (const statusPath of [
        '/app/manuals/.last-backup-success',
        '/opt/mw-panel/backend/manuals/.last-backup-success',
      ]) {
        try {
          const value = readFileSync(statusPath, 'utf8').trim();
          const parsed = new Date(value);
          if (!Number.isNaN(parsed.getTime())) {
            lastBackup = parsed.toISOString();
            break;
          }
        } catch {
          // El estado puede no estar montado en entornos de desarrollo.
        }
      }

      return {
        totalUsers,
        totalTeachers: academicStats.totalTeachers,
        totalStudents: academicStats.totalStudents,
        totalFamilies,
        totalSubjects: academicStats.totalSubjects,
        totalClassGroups: academicStats.totalClasses,
        totalMessages,
        totalActivities,
        academicYear: academicStats.academicYear,
        pendingEvaluations: academicStats.pendingEvaluations,
        averageGrade: academicStats.averageGrade,
        gradedStudents: academicStats.gradedStudents,
        systemUptime: `${uptimeDays} días, ${uptimeHours} horas`,
        lastBackup,
        activeUsers24h,
        storageUsed: Math.round((storageTotal - storageFree) * 100) / 100,
        storageTotal: Math.round(storageTotal * 100) / 100,
      };
    } catch (error) {
      console.error('Error getting system stats:', error);
      throw error;
    }
  }

  async getModulesStatus() {
    const checks = [
      { name: 'Usuarios y autenticación', repository: this.userRepository },
      { name: 'Estudiantes', repository: this.studentRepository },
      { name: 'Profesorado', repository: this.teacherRepository },
      { name: 'Familias', repository: this.familyRepository },
      { name: 'Asignaturas', repository: this.subjectRepository },
      { name: 'Grupos', repository: this.classGroupRepository },
      { name: 'Mensajería', repository: this.messageRepository },
      { name: 'Actividades', repository: this.activityRepository },
    ];
    const checkedAt = new Date().toISOString();

    return Promise.all(checks.map(async ({ name, repository }) => {
      try {
        const recordCount = await repository.count();
        return { name, enabled: true, checkedAt, status: 'healthy' as const, recordCount };
      } catch {
        return { name, enabled: true, checkedAt, status: 'error' as const, recordCount: null };
      }
    }));
  }

  async getSystemAlerts() {
    const fsStats = statfsSync('/');
    const total = Number(fsStats.blocks) * Number(fsStats.bsize);
    const free = Number(fsStats.bavail) * Number(fsStats.bsize);
    const usage = total > 0 ? ((total - free) / total) * 100 : 0;
    if (usage < 80) return [];
    return [{
      id: 'storage-high',
      type: 'warning',
      title: 'Uso de almacenamiento alto',
      description: `El uso de almacenamiento ha alcanzado el ${Math.round(usage)}%`,
      timestamp: new Date().toISOString(),
      resolved: false,
    }];
  }

  async getRecentActivity() {
    try {
      // Get recent user logins
      const recentLogins = await this.userRepository.find({
        where: {
          lastLoginAt: MoreThan(new Date(Date.now() - 24 * 60 * 60 * 1000)),
        },
        relations: ['profile'],
        order: { lastLoginAt: 'DESC' },
        take: 10
      });

      const activities = recentLogins.map(user => ({
        id: user.id,
        action: 'Inicio de sesión',
        user: `${user.profile?.firstName || ''} ${user.profile?.lastName || ''} (${user.role})`.trim(),
        timestamp: user.lastLoginAt?.toISOString() || new Date().toISOString(),
        type: 'login',
      }));

      return activities.sort((a, b) => 
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
    } catch (error) {
      console.error('Error getting recent activity:', error);
      throw error;
    }
  }
}
