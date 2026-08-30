import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StudentNeedGroup } from '../entities/student-need-group.entity';
import { StudentNeedGroupMember } from '../entities/student-need-group-member.entity';
import { Student } from '../../students/entities/student.entity';
import { CreateNeedGroupDto, UpdateNeedGroupDto } from '../dto/student-need-group.dto';

@Injectable()
export class StudentNeedGroupService {
  constructor(
    @InjectRepository(StudentNeedGroup) private readonly groupRepo: Repository<StudentNeedGroup>,
    @InjectRepository(StudentNeedGroupMember) private readonly memberRepo: Repository<StudentNeedGroupMember>,
    @InjectRepository(Student) private readonly studentRepo: Repository<Student>,
  ) {}

  list(academicYearId?: string): Promise<StudentNeedGroup[]> {
    return this.groupRepo.find({ where: academicYearId ? { academicYearId } : {}, order: { name: 'ASC' } });
  }

  create(dto: CreateNeedGroupDto, createdBy: string): Promise<StudentNeedGroup> {
    const row = this.groupRepo.create({ ...dto, description: dto.description ?? null, createdBy });
    return this.groupRepo.save(row);
  }

  async update(id: string, dto: UpdateNeedGroupDto): Promise<StudentNeedGroup> {
    const row = await this.groupRepo.findOneOrFail({ where: { id } });
    Object.assign(row, dto);
    return this.groupRepo.save(row);
  }

  async remove(id: string): Promise<void> {
    await this.groupRepo.delete(id);
  }

  async listMembers(needGroupId: string) {
    const members = await this.memberRepo.find({
      where: { needGroupId },
      relations: ['student', 'student.user', 'student.user.profile'],
    });
    return members.map((m) => ({
      studentId: m.studentId,
      fullName: (m.student as any)?.user?.profile?.fullName ?? (m.student as any)?.user?.email ?? m.studentId,
      enrollmentNumber: (m.student as any)?.enrollmentNumber,
    }));
  }

  async addMembers(needGroupId: string, studentIds: string[], assignedBy: string): Promise<void> {
    for (const studentId of studentIds) {
      const existing = await this.memberRepo.findOne({ where: { needGroupId, studentId } });
      if (existing) continue;
      const row = this.memberRepo.create({ needGroupId, studentId, assignedBy });
      await this.memberRepo.save(row);
    }
  }

  async removeMember(needGroupId: string, studentId: string): Promise<void> {
    await this.memberRepo.delete({ needGroupId, studentId });
  }

  async listGroupsForStudent(studentId: string): Promise<{ id: string; name: string }[]> {
    const memberships = await this.memberRepo.find({
      where: { studentId },
      relations: ['needGroup'],
    });
    return memberships
      .filter((m) => m.needGroup?.isActive)
      .map((m) => ({ id: m.needGroup.id, name: m.needGroup.name }));
  }
}
