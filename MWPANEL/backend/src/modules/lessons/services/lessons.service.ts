import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindManyOptions, In, Brackets } from 'typeorm';
import { 
  LessonWorkspace, 
  LessonFolder, 
  LessonResource, 
  LessonResourceShare,
  LessonResourceAccessLog,
  LessonResourceType,
  LessonResourceVisibility 
} from '../entities';
import {
  CreateLessonWorkspaceDto,
  UpdateLessonWorkspaceDto,
  CreateLessonFolderDto,
  UpdateLessonFolderDto,
  CreateLessonResourceDto,
  UpdateLessonResourceDto,
  LessonResourceQueryDto,
  LessonWorkspaceQueryDto,
  LessonFolderQueryDto,
  ShareLessonResourceDto,
  SetLessonResourceAudienceDto,
  LessonResourceAudienceMode,
  ReorderLessonFoldersDto,
  ReorderLessonResourcesDto
} from '../dto';
import { GoogleDriveService } from '../../educational-resources/services/google-drive.service';
import { LessonsGoogleDriveService } from './lessons-google-drive.service';
import { User, UserRole } from '../../users/entities/user.entity';
import { SubjectAssignment } from '../../students/entities/subject-assignment.entity';
import { Student } from '../../students/entities/student.entity';
import { FamilyStudent } from '../../users/entities/family.entity';
import type sharpFactory from 'sharp';

// El proyecto compila a CommonJS sin `esModuleInterop`: una importación default
// produce `require('sharp').default`, pero Sharp exporta directamente la función.
const sharp: typeof sharpFactory = require('sharp');

@Injectable()
export class LessonsService {
  private readonly logger = new Logger(LessonsService.name);

  constructor(
    @InjectRepository(LessonWorkspace)
    private readonly workspaceRepository: Repository<LessonWorkspace>,
    
    @InjectRepository(LessonFolder)
    private readonly folderRepository: Repository<LessonFolder>,
    
    @InjectRepository(LessonResource)
    private readonly resourceRepository: Repository<LessonResource>,
    
    @InjectRepository(LessonResourceShare)
    private readonly shareRepository: Repository<LessonResourceShare>,
    
    @InjectRepository(LessonResourceAccessLog)
    private readonly accessLogRepository: Repository<LessonResourceAccessLog>,

    @InjectRepository(SubjectAssignment)
    private readonly subjectAssignmentRepository: Repository<SubjectAssignment>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(FamilyStudent)
    private readonly familyStudentRepository: Repository<FamilyStudent>,
    
    private readonly googleDriveService: GoogleDriveService,
    private readonly lessonsGoogleDriveService: LessonsGoogleDriveService,
  ) {
  }

  // ========================================
  // WORKSPACE OPERATIONS
  // ========================================

  async createWorkspace(dto: CreateLessonWorkspaceDto, userId: string): Promise<LessonWorkspace> {
    const assignment = await this.subjectAssignmentRepository.findOne({
      where: { id: dto.subjectAssignmentId },
      relations: ['teacher', 'teacher.user'],
    });
    if (!assignment) {
      throw new NotFoundException('Asignación de asignatura no encontrada');
    }
    if (!(await this.isAdmin(userId)) && assignment.teacher?.user?.id !== userId) {
      throw new ForbiddenException('No puedes crear un workspace para otra persona');
    }

    // Verificar que no existe ya un workspace para esta asignación
    const existingWorkspace = await this.workspaceRepository.findOne({
      where: { subjectAssignmentId: dto.subjectAssignmentId }
    });

    if (existingWorkspace) {
      // Un espacio eliminado se conserva como histórico, pero puede reutilizarse
      // como una biblioteca nueva y vacía. Sus carpetas y materiales anteriores
      // permanecen inactivos y nunca reaparecen ni se comparten automáticamente.
      if (existingWorkspace.isArchived === true || existingWorkspace.isActive === false) {
        existingWorkspace.name = dto.name?.trim() || null;
        existingWorkspace.description = dto.description?.trim() || null;
        existingWorkspace.isActive = dto.isActive ?? true;
        existingWorkspace.isArchived = false;
        existingWorkspace.headerDriveFileId = null;
        existingWorkspace.headerMimeType = null;
        return this.workspaceRepository.save(existingWorkspace);
      }

      // No borrar automáticamente por un fallo de Drive: getFileInfo no distingue
      // de forma fiable entre un 404 real y un error transitorio de red/credenciales.
      throw new BadRequestException('Ya existe una biblioteca activa para esta asignación');
    }

    // Crear workspace en Google Drive si no se proporciona
    let driveFolderId = dto.driveFolderId;
    this.logger.log(`🎯 DEBUG createWorkspace - driveFolderId: ${driveFolderId}, isDriveConfigured: ${this.lessonsGoogleDriveService.isDriveConfigured()}`);
    if (!driveFolderId && this.lessonsGoogleDriveService.isDriveConfigured()) {
      this.logger.log(`🚀 DEBUG createWorkspace - Entering Google Drive creation path`);
      try {
        // Crear el workspace y sincronizar con Drive automáticamente después
        const workspace = this.workspaceRepository.create({
          subjectAssignmentId: dto.subjectAssignmentId,
          name: dto.name?.trim() || null,
          description: dto.description?.trim() || null,
          isActive: dto.isActive ?? true,
        });
        
        const savedWorkspace = await this.workspaceRepository.save(workspace);
        this.logger.log(`🚀 DEBUG createWorkspace - Saved workspace ${savedWorkspace.id}, about to sync with Drive`);
        
        // Sincronizar con Google Drive
        driveFolderId = await this.lessonsGoogleDriveService.syncWorkspaceWithDrive(savedWorkspace.id);
        
        return savedWorkspace;
      } catch (error) {
        this.logger.error('❌ Error creating Google Drive workspace folder:', error);
        this.logger.error('❌ Error details:', error.message);
        this.logger.error('❌ Error stack:', error.stack);
        // Continuar sin carpeta de Drive si hay error
      }
    }

    const workspace = this.workspaceRepository.create({
      subjectAssignmentId: dto.subjectAssignmentId,
      name: dto.name?.trim() || null,
      description: dto.description?.trim() || null,
      driveFolderId,
      isActive: dto.isActive ?? true,
    });

    return await this.workspaceRepository.save(workspace);
  }

  async getWorkspaces(query: LessonWorkspaceQueryDto, userId: string): Promise<LessonWorkspace[]> {
    const baseRelations = [
      'subjectAssignment',
      'subjectAssignment.subject',
      'subjectAssignment.classGroup',
      'subjectAssignment.teacher',
      'subjectAssignment.teacher.user',
      'subjectAssignment.teacher.user.profile',
      'subjectAssignment.academicYear',
      'ownerUser',
      'ownerUser.profile',
      'historicalSubject',
      'historicalAcademicYear',
    ];

    // Incluir folders si se solicita
    if (query.includeFolders) {
      baseRelations.push('folders');
    }

    // Incluir estadísticas si se solicita
    if (query.includeStats) {
      baseRelations.push('folders.resources');
    }

    const findOptions: FindManyOptions<LessonWorkspace> = {
      where: {},
      relations: baseRelations
    };

    if (query.isActive !== undefined) {
      findOptions.where = { ...findOptions.where, isActive: query.isActive };
    }

    if (query.isArchived !== undefined) {
      findOptions.where = { ...findOptions.where, isArchived: query.isArchived };
    }
    const workspaces = await this.workspaceRepository.find(findOptions);
    
    // Filtrar workspaces por usuario - solo devolver workspaces del profesor actual
    if (userId && Array.isArray(workspaces) && !(await this.isAdmin(userId))) {
      const filteredWorkspaces = workspaces.filter(
        (workspace) => this.getWorkspaceOwnerUserId(workspace) === userId,
      );
      return filteredWorkspaces;
    }

    return workspaces;
  }

  async getWorkspaceById(id: string, userId: string): Promise<LessonWorkspace> {
    const workspace = await this.workspaceRepository.findOne({
      where: { id },
      relations: [
        'folders',
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'subjectAssignment.academicYear',
        'ownerUser',
        'ownerUser.profile',
        'historicalSubject',
        'historicalAcademicYear',
      ]
    });

    if (!workspace) {
      throw new NotFoundException('Workspace no encontrado');
    }

    if (!(await this.isAdmin(userId)) && this.getWorkspaceOwnerUserId(workspace) !== userId) {
      throw new ForbiddenException('No tienes acceso a este workspace');
    }

    return workspace;
  }

  async updateWorkspace(id: string, dto: UpdateLessonWorkspaceDto, userId: string): Promise<LessonWorkspace> {
    const currentWorkspace = await this.getWorkspaceById(id, userId);
    const isAdmin = await this.isAdmin(userId);

    await this.workspaceRepository.manager.transaction(async (manager) => {
      const workspaceRepository = manager.getRepository(LessonWorkspace);
      const assignmentRepository = manager.getRepository(SubjectAssignment);

      const lockedWorkspace = await workspaceRepository
        .createQueryBuilder('workspace')
        .where('workspace.id = :id', { id })
        .setLock('pessimistic_write')
        .getOne();

      if (!lockedWorkspace) throw new NotFoundException('Espacio de lecciones no encontrado');

      // PostgreSQL no permite aplicar FOR UPDATE sobre el lado nullable de los
      // LEFT JOIN. Bloqueamos primero exclusivamente la fila del workspace y,
      // ya dentro de la misma transacción, cargamos aparte las relaciones que
      // necesitamos para autorizar el cambio.
      const workspace = await workspaceRepository.findOne({
        where: { id },
        relations: [
          'subjectAssignment',
          'subjectAssignment.teacher',
          'subjectAssignment.teacher.user',
          'ownerUser',
        ],
      });

      if (!workspace) throw new NotFoundException('Espacio de lecciones no encontrado');
      if (!isAdmin && this.getWorkspaceOwnerUserId(workspace) !== userId) {
        throw new ForbiddenException('No puedes editar una biblioteca de otro profesor');
      }

      const assignmentChanged = Boolean(
        dto.subjectAssignmentId && dto.subjectAssignmentId !== workspace.subjectAssignmentId,
      );

      if (assignmentChanged) {
        const targetAssignment = await assignmentRepository.findOne({
          where: { id: dto.subjectAssignmentId },
          relations: ['teacher', 'teacher.user'],
        });
        if (!targetAssignment) throw new NotFoundException('Asignación académica no encontrada');
        if (!isAdmin && targetAssignment.teacher?.user?.id !== userId) {
          throw new ForbiddenException('Solo puedes vincular tus propias asignaciones docentes');
        }

        const duplicate = await workspaceRepository.findOne({
          where: { subjectAssignmentId: targetAssignment.id },
          select: ['id'],
        });
        if (duplicate && duplicate.id !== workspace.id) {
          throw new BadRequestException('La asignación seleccionada ya tiene una biblioteca');
        }

        workspace.subjectAssignmentId = targetAssignment.id;

        // Una audiencia pertenece al contexto académico anterior. Al cambiar la
        // asignación se conserva el material, pero se revocan las concesiones
        // activas para no exponerlo a alumnos del grupo anterior.
        const resourceIds = (await manager
          .getRepository(LessonResource)
          .createQueryBuilder('resource')
          .innerJoin('resource.lessonFolder', 'folder')
          .where('folder.workspaceId = :workspaceId', { workspaceId: workspace.id })
          .select('resource.id', 'id')
          .getRawMany<{ id: string }>())
          .map((resource) => resource.id);

        if (resourceIds.length > 0) {
          await manager.getRepository(LessonResource).update(
            { id: In(resourceIds) },
            { visibility: LessonResourceVisibility.PRIVATE },
          );
          await manager.getRepository(LessonResourceShare).update(
            { resourceId: In(resourceIds), isEnabled: true },
            { isEnabled: false },
          );
        }
      }

      if (dto.name !== undefined) workspace.name = dto.name.trim() || null;
      if (dto.description !== undefined) workspace.description = dto.description.trim() || null;
      if (dto.isActive !== undefined) workspace.isActive = dto.isActive;
      await workspaceRepository.save(workspace);
    });

    this.logger.log(
      `[Lessons] Workspace ${currentWorkspace.id} updated; assignment changed: ${Boolean(dto.subjectAssignmentId && dto.subjectAssignmentId !== currentWorkspace.subjectAssignmentId)}`,
    );
    return this.getWorkspaceById(id, userId);
  }

  async updateWorkspaceHeader(id: string, fileBuffer: Buffer, userId: string): Promise<LessonWorkspace> {
    const workspace = await this.getWorkspaceById(id, userId);
    if (!this.lessonsGoogleDriveService.isDriveConfigured()) {
      throw new BadRequestException('El almacenamiento del centro no está disponible en este momento');
    }

    let metadata;
    try {
      metadata = await sharp(fileBuffer).metadata();
    } catch {
      throw new BadRequestException('El archivo no es una imagen válida');
    }
    if (!metadata.width || !metadata.height || metadata.width < 800 || metadata.height < 320) {
      throw new BadRequestException('La cabecera debe medir al menos 800 × 320 px; recomendamos 1600 × 640 px');
    }

    const processed = await sharp(fileBuffer)
      .rotate()
      .resize(1600, 640, { fit: 'cover', position: 'centre' })
      .webp({ quality: 84, effort: 4 })
      .toBuffer();

    let driveFolderId = workspace.driveFolderId;
    if (!driveFolderId) {
      driveFolderId = await this.lessonsGoogleDriveService.syncWorkspaceWithDrive(workspace.id);
    }
    const uploaded = await this.lessonsGoogleDriveService.uploadLessonFile(
      processed,
      `cabecera-biblioteca-${workspace.id}.webp`,
      'image/webp',
      driveFolderId,
    );

    const previousFileId = workspace.headerDriveFileId;
    workspace.driveFolderId = driveFolderId;
    workspace.headerDriveFileId = uploaded.fileId;
    workspace.headerMimeType = 'image/webp';
    await this.workspaceRepository.save(workspace);

    if (previousFileId && previousFileId !== uploaded.fileId) {
      await this.lessonsGoogleDriveService.deleteFile(previousFileId).catch((error) => {
        this.logger.warn(`[Lessons] No se pudo retirar la cabecera anterior ${previousFileId}: ${error.message}`);
      });
    }
    return this.getWorkspaceById(id, userId);
  }

  async getWorkspaceHeader(id: string, userId: string) {
    const workspace = await this.workspaceRepository.findOne({
      where: { id },
      relations: [
        'subjectAssignment',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
      ],
    });
    if (!workspace) throw new NotFoundException('Biblioteca no encontrada');
    if (!(await this.canAccessWorkspace(workspace, userId))) {
      throw new ForbiddenException('No tienes acceso a la cabecera de esta biblioteca');
    }
    if (!workspace.headerDriveFileId) throw new NotFoundException('Esta biblioteca utiliza la cabecera automática');
    return {
      stream: await this.lessonsGoogleDriveService.getFileStream(workspace.headerDriveFileId),
      mimeType: workspace.headerMimeType || 'image/webp',
    };
  }

  async deleteWorkspaceHeader(id: string, userId: string): Promise<LessonWorkspace> {
    const workspace = await this.getWorkspaceById(id, userId);
    const previousFileId = workspace.headerDriveFileId;
    workspace.headerDriveFileId = null;
    workspace.headerMimeType = null;
    await this.workspaceRepository.save(workspace);
    if (previousFileId) {
      await this.lessonsGoogleDriveService.deleteFile(previousFileId).catch((error) => {
        this.logger.warn(`[Lessons] No se pudo retirar la cabecera ${previousFileId}: ${error.message}`);
      });
    }
    return this.getWorkspaceById(id, userId);
  }

  async deleteWorkspace(id: string, userId: string): Promise<void> {
    await this.getWorkspaceById(id, userId);
    await this.workspaceRepository.manager.transaction(async (manager) => {
      const resourceIds = (await manager.getRepository(LessonResource)
        .createQueryBuilder('resource')
        .innerJoin('resource.lessonFolder', 'folder')
        .where('folder.workspaceId = :workspaceId', { workspaceId: id })
        .select('resource.id', 'id')
        .getRawMany<{ id: string }>())
        .map((resource) => resource.id);

      if (resourceIds.length) {
        await manager.getRepository(LessonResource).update(
          { id: In(resourceIds) },
          { isActive: false, visibility: LessonResourceVisibility.PRIVATE },
        );
        await manager.getRepository(LessonResourceShare).update(
          { resourceId: In(resourceIds), isEnabled: true },
          { isEnabled: false },
        );
      }
      await manager.getRepository(LessonFolder).update({ workspaceId: id }, { isActive: false });
      await manager.getRepository(LessonWorkspace).update(id, { isActive: false, isArchived: true });
    });
  }

  async archiveWorkspace(id: string, userId: string): Promise<LessonWorkspace> {
    const workspace = await this.getWorkspaceById(id, userId);
    
    workspace.isArchived = true;
    workspace.isActive = false; // También marcarlo como inactivo
    
    return await this.workspaceRepository.save(workspace);
  }

  async unarchiveWorkspace(id: string, userId: string): Promise<LessonWorkspace> {
    const workspace = await this.getWorkspaceById(id, userId);
    
    workspace.isArchived = false;
    workspace.isActive = true; // También marcarlo como activo
    
    return await this.workspaceRepository.save(workspace);
  }

  async cloneWorkspace(id: string, newAcademicYearId: string, userId: string): Promise<LessonWorkspace> {
    const originalWorkspace = await this.workspaceRepository.findOne({
      where: { id },
      relations: [
        'subjectAssignment',
        'subjectAssignment.subject',
        'subjectAssignment.classGroup',
        'subjectAssignment.teacher',
        'subjectAssignment.teacher.user',
        'subjectAssignment.teacher.user.profile',
        'folders',
        'folders.resources'
      ]
    });

    if (!originalWorkspace) {
      throw new NotFoundException('Workspace no encontrado');
    }

    if (!(await this.isAdmin(userId)) && this.getWorkspaceOwnerUserId(originalWorkspace) !== userId) {
      throw new ForbiddenException('No tienes acceso a este workspace');
    }

    if (!originalWorkspace.subjectAssignment) {
      throw new BadRequestException(
        'Una biblioteca histórica no se duplica automáticamente; crea primero la asignación del curso de destino',
      );
    }

    if (originalWorkspace.subjectAssignment.academicYearId === newAcademicYearId) {
      throw new BadRequestException('El curso de destino debe ser distinto al curso original');
    }

    const candidates = await this.subjectAssignmentRepository.find({
      where: {
        teacherId: originalWorkspace.subjectAssignment.teacherId,
        subjectId: originalWorkspace.subjectAssignment.subjectId,
        academicYearId: newAcademicYearId,
      },
      relations: ['classGroup'],
    });

    const sameNamedCandidates = candidates.filter((candidate) =>
      (candidate.name || null) === (originalWorkspace.subjectAssignment.name || null),
    );
    const targetCandidates = sameNamedCandidates.length ? sameNamedCandidates : candidates;
    if (targetCandidates.length === 0) {
      throw new BadRequestException(
        'Primero debe existir una asignación del mismo profesor y materia en el curso de destino',
      );
    }
    if (targetCandidates.length > 1) {
      throw new BadRequestException(
        'Hay varias asignaciones posibles en el curso de destino; configure una agrupación inequívoca antes de clonar',
      );
    }
    const targetAssignment = targetCandidates[0];

    const existingTargetWorkspace = await this.workspaceRepository.findOne({
      where: { subjectAssignmentId: targetAssignment.id },
    });
    if (existingTargetWorkspace) {
      throw new BadRequestException('Ya existe un workspace para la asignación del curso de destino');
    }
    
    // Crear el nuevo workspace
    const newWorkspace = this.workspaceRepository.create({
      subjectAssignmentId: targetAssignment.id,
      isActive: true,
      isArchived: false,
    });

    const savedWorkspace = await this.workspaceRepository.save(newWorkspace);

    // Clonar carpetas y estructura (pero no los archivos por ahora)
    if (originalWorkspace.folders && originalWorkspace.folders.length > 0) {
      for (const folder of originalWorkspace.folders) {
        await this.createFolder(savedWorkspace.id, {
          name: folder.name,
          description: folder.description,
          orderIndex: folder.orderIndex,
          isActive: true
        }, userId);
      }
    }

    // Crear carpeta en Google Drive para el nuevo workspace
    if (this.lessonsGoogleDriveService.isDriveConfigured()) {
      try {
        await this.lessonsGoogleDriveService.syncWorkspaceWithDrive(savedWorkspace.id);
      } catch (error) {
        console.error('Error creating Google Drive folder for cloned workspace:', error);
      }
    }

    return savedWorkspace;
  }

  private async isAdmin(userId: string): Promise<boolean> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role'],
    });
    return user?.role === UserRole.ADMIN;
  }

  // ========================================
  // FOLDER OPERATIONS
  // ========================================

  async createFolder(workspaceId: string, dto: CreateLessonFolderDto, userId: string): Promise<LessonFolder> {
    const workspace = await this.getWorkspaceById(workspaceId, userId);

    // Crear carpeta de lección en Google Drive automáticamente
    let driveFolderId = dto.driveFolderId;
    if (!driveFolderId && this.lessonsGoogleDriveService.isDriveConfigured()) {
      try {
        // Asegurar que el workspace tenga carpeta en Drive
        if (!workspace.driveFolderId) {
          await this.lessonsGoogleDriveService.syncWorkspaceWithDrive(workspace.id);
          // Refrescar workspace data
          const updatedWorkspace = await this.workspaceRepository.findOne({ where: { id: workspaceId } });
          if (updatedWorkspace) {
            workspace.driveFolderId = updatedWorkspace.driveFolderId;
          }
        }

        // Crear carpeta de lección
        if (workspace.driveFolderId) {
          driveFolderId = await this.lessonsGoogleDriveService.createLessonFolder(
            workspace.driveFolderId,
            dto.name
          );
        }
      } catch (error) {
        console.error('Error creating Google Drive lesson folder:', error);
      }
    }

    // Calcular orderIndex si no se proporciona
    let orderIndex = dto.orderIndex;
    if (orderIndex === undefined) {
      const maxOrder = await this.folderRepository
        .createQueryBuilder('folder')
        .select('MAX(folder.orderIndex)', 'max')
        .where('folder.workspaceId = :workspaceId', { workspaceId })
        .getRawOne();
      
      orderIndex = (maxOrder?.max || 0) + 1;
    }

    const folder = this.folderRepository.create({
      workspaceId,
      name: dto.name,
      description: dto.description,
      orderIndex,
      driveFolderId,
      isActive: dto.isActive ?? true,
    });

    return await this.folderRepository.save(folder);
  }

  async getFolders(query: LessonFolderQueryDto, userId: string): Promise<LessonFolder[]> {
    const findOptions: FindManyOptions<LessonFolder> = {
      where: {},
      relations: query.includeResources
        ? ['resources', 'workspace', 'workspace.subjectAssignment']
        : ['workspace', 'workspace.subjectAssignment'],
      order: {}
    };

    if (query.workspaceId) {
      findOptions.where = { ...findOptions.where, workspaceId: query.workspaceId };
    }

    if (query.isActive !== undefined) {
      findOptions.where = { ...findOptions.where, isActive: query.isActive };
    }

    // Ordenamiento
    findOptions.order[query.sortBy] = query.sortOrder;

    const folders = await this.folderRepository.find(findOptions);
    const accessibleWorkspaceIds = new Set(await this.getAccessibleWorkspaceIds(userId));
    return folders.filter((folder) => accessibleWorkspaceIds.has(folder.workspaceId));
  }

  async getFolderById(id: string, userId: string): Promise<LessonFolder> {
    const folder = await this.folderRepository.findOne({
      where: { id },
      relations: ['resources', 'workspace', 'workspace.subjectAssignment']
    });

    if (!folder) {
      throw new NotFoundException('Carpeta no encontrada');
    }

    if (!(await this.canAccessWorkspace(folder.workspace, userId))) {
      throw new ForbiddenException('No tienes acceso a esta carpeta');
    }

    return folder;
  }

  async updateFolder(id: string, dto: UpdateLessonFolderDto, userId: string): Promise<LessonFolder> {
    const folder = await this.getFolderById(id, userId);

    // Actualizar campos
    if (dto.name !== undefined) folder.name = dto.name;
    if (dto.description !== undefined) folder.description = dto.description;
    if (dto.orderIndex !== undefined) folder.orderIndex = dto.orderIndex;
    if (dto.isActive !== undefined) folder.isActive = dto.isActive;

    return await this.folderRepository.save(folder);
  }

  async deleteFolder(id: string, userId: string): Promise<void> {
    await this.getFolderById(id, userId);
    await this.folderRepository.manager.transaction(async (manager) => {
      const resources = await manager.getRepository(LessonResource).find({
        where: { lessonFolderId: id },
        select: ['id'],
      });
      const resourceIds = resources.map((resource) => resource.id);
      if (resourceIds.length) {
        await manager.getRepository(LessonResource).update(
          { id: In(resourceIds) },
          { isActive: false, visibility: LessonResourceVisibility.PRIVATE },
        );
        await manager.getRepository(LessonResourceShare).update(
          { resourceId: In(resourceIds), isEnabled: true },
          { isEnabled: false },
        );
      }
      await manager.getRepository(LessonFolder).update(id, { isActive: false });
    });
  }

  async reorderFolders(workspaceId: string, dto: ReorderLessonFoldersDto, userId: string): Promise<void> {
    const workspace = await this.getWorkspaceById(workspaceId, userId);

    // Verificar que todas las carpetas pertenecen al workspace
    const folders = await this.folderRepository.find({
      where: { 
        id: In(dto.folderIds),
        workspaceId 
      }
    });

    if (folders.length !== dto.folderIds.length) {
      throw new BadRequestException('Algunas carpetas no pertenecen al workspace especificado');
    }

    // Actualizar orderIndex según el nuevo orden
    const updatePromises = dto.folderIds.map((folderId, index) => {
      return this.folderRepository.update(folderId, { orderIndex: index + 1 });
    });

    await Promise.all(updatePromises);
  }

  // ========================================
  // RESOURCE OPERATIONS
  // ========================================

  async createResource(folderId: string, dto: CreateLessonResourceDto, userId: string): Promise<LessonResource> {
    const folder = await this.getFolderById(folderId, userId);

    // Calcular orderIndex si no se proporciona
    let orderIndex = dto.orderIndex;
    if (orderIndex === undefined) {
      const maxOrder = await this.resourceRepository
        .createQueryBuilder('resource')
        .select('MAX(resource.orderIndex)', 'max')
        .where('resource.lessonFolderId = :folderId', { folderId })
        .getRawOne();
      
      orderIndex = (maxOrder?.max || 0) + 1;
    }

    const resource = this.resourceRepository.create({
      lessonFolderId: folderId,
      createdById: userId,
      title: dto.name,
      description: dto.description,
      type: dto.type,
      visibility: dto.visibility,
      orderIndex,
      isActive: dto.isActive ?? true,
      tags: dto.tags || [],
    });

    const typedDto = dto as any;

    if ([LessonResourceType.FILE, LessonResourceType.PRESENTATION].includes(dto.type)) {
      resource.driveFileId = typedDto.driveFileId;
      resource.fileName = typedDto.originalFileName || typedDto.fileName;
      resource.mimeType = typedDto.mimeType;
      resource.fileSize = typedDto.fileSize;
      resource.webViewLink = typedDto.webViewLink;
      resource.downloadLink = typedDto.downloadLink;
    }

    // Handle TSX-specific fields if it's a TSX artifact
    if (dto.type === LessonResourceType.TSX_ARTIFACT) {
      const tsxDto = typedDto;
      if (tsxDto.sourceCode) {
        resource.tsxCode = tsxDto.sourceCode;
      }
      if (tsxDto.componentProps) {
        resource.tsxProps = tsxDto.componentProps;
      }
      if (tsxDto.dependencies) {
        resource.tsxDependencies = tsxDto.dependencies;
      }
      if (tsxDto.customStyles || tsxDto.styles) {
        resource.tsxStyles = tsxDto.customStyles || tsxDto.styles;
      }
    }

    // Handle other resource type specific fields
    if (dto.type === LessonResourceType.INTERNAL_DOC) {
      const docDto = typedDto;
      if (docDto.htmlContent) {
        resource.internalContent = docDto.htmlContent;
      }
    }

    if (dto.type === LessonResourceType.WEB_LINK || dto.type === LessonResourceType.YOUTUBE_LINK) {
      const linkDto = typedDto;
      const externalUrl = linkDto.youtubeUrl || linkDto.webUrl || linkDto.url;
      if (externalUrl) {
        resource.externalUrl = externalUrl;
      }
    }

    return await this.resourceRepository.save(resource);
  }

  async getResources(query: LessonResourceQueryDto, userId: string): Promise<{ data: LessonResource[]; total: number }> {
    if (query.tags?.length) {
      throw new BadRequestException('Este catálogo no admite todavía filtrado por etiquetas');
    }

    const queryBuilder = this.resourceRepository.createQueryBuilder('resource')
      .leftJoinAndSelect('resource.createdBy', 'createdBy')
      .leftJoinAndSelect('resource.lessonFolder', 'folder')
      .leftJoinAndSelect('folder.workspace', 'workspace')
      .leftJoinAndSelect('workspace.subjectAssignment', 'subjectAssignment')
      .leftJoinAndSelect('subjectAssignment.subject', 'subject')
      .leftJoinAndSelect('subjectAssignment.classGroup', 'classGroup')
      .leftJoinAndSelect('subjectAssignment.academicYear', 'academicYear')
      .leftJoinAndSelect('workspace.ownerUser', 'workspaceOwner')
      .leftJoinAndSelect('workspaceOwner.profile', 'workspaceOwnerProfile')
      .leftJoinAndSelect('workspace.historicalSubject', 'historicalSubject')
      .leftJoinAndSelect('workspace.historicalAcademicYear', 'historicalAcademicYear')
      .leftJoinAndSelect('resource.shares', 'shares');

    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role'],
    });
    if (!user) {
      throw new ForbiddenException('Usuario no válido');
    }

    if (user.role !== UserRole.ADMIN) {
      const accessibleWorkspaceIds = await this.getAccessibleWorkspaceIds(userId);
      queryBuilder.andWhere(new Brackets((access) => {
        access
          .where('resource.createdById = :accessUserId', { accessUserId: userId })
          .orWhere(
            'EXISTS (SELECT 1 FROM lesson_resource_shares access_share WHERE access_share.resource_id = resource.id AND access_share.shared_with_id = :accessUserId AND COALESCE(access_share.is_active, true) = true AND (access_share.expires_at IS NULL OR access_share.expires_at > NOW()))',
            { accessUserId: userId },
          )
          .orWhere('resource.visibility IN (:...schoolVisibilities)', {
            schoolVisibilities: [LessonResourceVisibility.PUBLIC, LessonResourceVisibility.SCHOOL],
          });

        if (accessibleWorkspaceIds.length) {
          access.orWhere(
            '(resource.visibility = :classVisibility AND folder.workspaceId IN (:...accessibleWorkspaceIds))',
            {
              classVisibility: LessonResourceVisibility.CLASS,
              accessibleWorkspaceIds,
            },
          );
        }
      }));
    }

    // Filtros
    if (query.folderId) {
      queryBuilder.andWhere('resource.lessonFolderId = :folderId', { folderId: query.folderId });
    }

    if (query.type) {
      queryBuilder.andWhere('resource.type = :type', { type: query.type });
    }

    if (query.visibility) {
      queryBuilder.andWhere('resource.visibility = :visibility', { visibility: query.visibility });
    }

    if (query.isActive !== undefined) {
      queryBuilder.andWhere('resource.isActive = :isActive', { isActive: query.isActive });
    }

    if (query.search) {
      queryBuilder.andWhere(
        '(resource.title ILIKE :search OR resource.description ILIKE :search)',
        { search: `%${query.search}%` }
      );
    }

    if (query.ownOnly) {
      queryBuilder.andWhere('resource.createdById = :userId', { userId });
    }

    if (query.includeShared) {
      // Incluir recursos compartidos conmigo
      queryBuilder.andWhere(new Brackets((shared) => {
        shared
          .where('resource.createdById = :userId', { userId })
          .orWhere(
            'EXISTS (SELECT 1 FROM lesson_resource_shares lrs WHERE lrs.resource_id = resource.id AND lrs.shared_with_id = :userId AND COALESCE(lrs.is_active, true) = true AND (lrs.expires_at IS NULL OR lrs.expires_at > NOW()))',
            { userId },
          );
      }));
    }

    // Ordenamiento
    const sortColumn = query.sortBy === 'name' ? 'title' : query.sortBy;
    queryBuilder.orderBy(`resource.${sortColumn}`, query.sortOrder);

    // Paginación
    const offset = (query.page - 1) * query.limit;
    queryBuilder.skip(offset).take(query.limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return { data, total };
  }

  async getResourceById(id: string, userId: string): Promise<LessonResource> {
    const resource = await this.getResourceForMedia(id, userId);

    // Registrar una única apertura lógica. Las peticiones Range del reproductor
    // no deben inflar las estadísticas de visualización.
    await this.logResourceAccess(resource.id, userId, 'view');

    return resource;
  }

  async getResourceForMedia(id: string, userId: string): Promise<LessonResource> {
    // Validar parámetros de entrada
    if (!id) {
      throw new BadRequestException('Resource ID is required');
    }
    if (!userId) {
      throw new BadRequestException('User ID is required');
    }

    const resource = await this.resourceRepository.findOne({
      where: { id },
      relations: [
        'createdBy',
        'lessonFolder',
        'lessonFolder.workspace',
        'lessonFolder.workspace.subjectAssignment',
        'lessonFolder.workspace.subjectAssignment.subject',
        'lessonFolder.workspace.subjectAssignment.classGroup',
        'lessonFolder.workspace.subjectAssignment.academicYear',
        'lessonFolder.workspace.ownerUser',
        'lessonFolder.workspace.ownerUser.profile',
        'lessonFolder.workspace.historicalSubject',
        'lessonFolder.workspace.historicalAcademicYear',
        'shares',
        'accessLogs',
      ]
    });

    if (!resource) {
      throw new NotFoundException('Recurso no encontrado');
    }

    // Verificar permisos de acceso
    await this.checkResourceAccess(resource, userId);

    return resource;
  }

  async updateResource(id: string, dto: UpdateLessonResourceDto, userId: string): Promise<LessonResource> {
    // Validar que el ID no sea nulo
    if (!id) {
      throw new BadRequestException('Resource ID is required');
    }

    const resource = await this.getResourceById(id, userId);

    // Verificar permisos de edición
    if (resource.createdById !== userId && !(await this.isAdmin(userId))) {
      // Verificar si tiene permisos de edición por compartir
      const share = await this.shareRepository.findOne({
        where: {
          resourceId: id,
          sharedWithId: userId,
          permissionLevel: In(['edit', 'admin'])
        }
      });

      if (!share || share.isExpired) {
        throw new ForbiddenException('No tienes permisos para editar este recurso');
      }
    }

    // Actualizar campos básicos
    if (dto.name !== undefined) resource.title = dto.name;
    if (dto.description !== undefined) resource.description = dto.description;
    if (dto.visibility !== undefined) resource.visibility = dto.visibility;
    if (dto.orderIndex !== undefined) resource.orderIndex = dto.orderIndex;
    if (dto.isActive !== undefined) resource.isActive = dto.isActive;
    if (dto.tags !== undefined) resource.tags = dto.tags;

    // *** CRITICAL FIX: Handle TSX-specific fields for updates ***
    let tsxCodeUpdate = null;
    let tsxPropsUpdate = null;
    let tsxDependenciesUpdate = null;
    let tsxStylesUpdate = null;

    // Check if this is a TSX artifact update by checking if sourceCode is present
    const tsxDto = dto as any; // Type assertion to access sourceCode field
    if (tsxDto.sourceCode !== undefined) {
      tsxCodeUpdate = tsxDto.sourceCode;
    }
    if (tsxDto.componentProps !== undefined) {
      tsxPropsUpdate = tsxDto.componentProps;
    }
    if (tsxDto.dependencies !== undefined) {
      tsxDependenciesUpdate = tsxDto.dependencies;
    }
    if (tsxDto.customStyles !== undefined) {
      tsxStylesUpdate = tsxDto.customStyles;
    }

    // Use enhanced SQL query that includes TSX fields with correct column names
    
    try {
      await this.resourceRepository.query(
        `UPDATE lesson_resources 
         SET title = $1, description = $2, visibility = $3, order_index = $4, is_active = $5,
             tsx_source_code = COALESCE($7, tsx_source_code),
             tsx_component_props = COALESCE($8, tsx_component_props),
             tsx_dependencies = COALESCE($9, tsx_dependencies),
             tsx_styles = COALESCE($10, tsx_styles),
             tags = $11,
             updated_at = NOW()
         WHERE id = $6`,
        [
          resource.title,
          resource.description,
          resource.visibility,
          resource.orderIndex,
          resource.isActive,
          id,
          tsxCodeUpdate,
          tsxPropsUpdate,
          tsxDependenciesUpdate,
          tsxStylesUpdate,
          resource.tags || [],
        ]
      );
    } catch (sqlError) {
      console.error('❌ [SQL] Raw SQL update query failed:', sqlError);
      console.error('❌ [SQL] Error details:', {
        message: sqlError.message,
        code: sqlError.code,
        detail: sqlError.detail,
        hint: sqlError.hint
      });
      throw sqlError;
    }


    // Devolver el recurso completo actualizado usando raw SQL para evitar mapeo de TypeORM
    try {
      const rawResults = await this.resourceRepository.query(
        `SELECT 
           lr.*,
           u.id as "createdBy_id", u.email as "createdBy_email", u.role as "createdBy_role",
           lf.id as "lessonFolder_id", lf.name as "lessonFolder_name"
         FROM lesson_resources lr
         LEFT JOIN users u ON lr.created_by_id = u.id
         LEFT JOIN lesson_folders lf ON lr.lesson_folder_id = lf.id
         WHERE lr.id = $1`,
        [id]
      );
      
      if (!rawResults || rawResults.length === 0) {
        throw new NotFoundException('Recurso no encontrado después de actualización');
      }
      
      const rawResource = rawResults[0];
      
      // Map raw result to LessonResource entity instance
      const updatedResource = new LessonResource();
      updatedResource.id = rawResource.id;
      updatedResource.lessonFolderId = rawResource.lesson_folder_id;
      updatedResource.type = rawResource.type;
      updatedResource.title = rawResource.title;
      updatedResource.description = rawResource.description;
      updatedResource.driveFileId = rawResource.drive_file_id;
      updatedResource.fileName = rawResource.file_name;
      updatedResource.mimeType = rawResource.mime_type;
      updatedResource.fileSize = rawResource.file_size;
      updatedResource.webViewLink = rawResource.web_view_link;
      updatedResource.downloadLink = rawResource.download_link;
      updatedResource.externalUrl = rawResource.external_url;
      updatedResource.internalContent = rawResource.internal_content;
      updatedResource.tsxCode = rawResource.tsx_source_code;
      updatedResource.tsxProps = rawResource.tsx_component_props;
      updatedResource.tsxDependencies = rawResource.tsx_dependencies;
      updatedResource.tsxStyles = rawResource.tsx_styles;
      updatedResource.orderIndex = rawResource.order_index;
      updatedResource.isActive = rawResource.is_active;
      updatedResource.visibility = rawResource.visibility;
      updatedResource.viewCount = rawResource.view_count;
      updatedResource.downloadCount = rawResource.download_count;
      updatedResource.createdById = rawResource.created_by_id;
      updatedResource.createdAt = rawResource.created_at;
      updatedResource.updatedAt = rawResource.updated_at;
      
      // Populate relations if data is available
      if (rawResource.createdBy_id) {
        updatedResource.createdBy = {
          id: rawResource.createdBy_id,
          email: rawResource.createdBy_email,
          role: rawResource.createdBy_role
        } as any;
      }
      
      if (rawResource.lessonFolder_id) {
        updatedResource.lessonFolder = {
          id: rawResource.lessonFolder_id,
          name: rawResource.lessonFolder_name
        } as any;
      }
      
      updatedResource.shares = []; // Will be populated by separate query if needed
      updatedResource.accessLogs = []; // Will be populated by separate query if needed
      
      return updatedResource;
      
    } catch (rawQueryError) {
      console.error('❌ [SQL] Raw resource fetch query failed:', rawQueryError);
      throw rawQueryError;
    }
  }

  async deleteResource(id: string, userId: string): Promise<void> {
    const resource = await this.getResourceById(id, userId);

    // Solo el creador puede eliminar
    if (resource.createdById !== userId && !(await this.isAdmin(userId))) {
      throw new ForbiddenException('Solo el creador puede eliminar este recurso');
    }

    // Actualización directa: el recurso se cargó con sus logs y destinatarios
    // para autorizar la operación; guardarlo como grafo intentaría modificar
    // relaciones históricas que deben permanecer intactas.
    await this.resourceRepository.manager.transaction(async (manager) => {
      await manager.getRepository(LessonResource).update(
        id,
        { isActive: false, visibility: LessonResourceVisibility.PRIVATE },
      );
      await manager.getRepository(LessonResourceShare).update(
        { resourceId: id, isEnabled: true },
        { isEnabled: false },
      );
    });
  }

  async reorderResources(folderId: string, dto: ReorderLessonResourcesDto, userId: string): Promise<void> {
    const folder = await this.getFolderById(folderId, userId);

    // Verificar que todos los recursos pertenecen a la carpeta
    const resources = await this.resourceRepository.find({
      where: { 
        id: In(dto.resourceIds),
        lessonFolderId: folderId 
      }
    });

    if (resources.length !== dto.resourceIds.length) {
      throw new BadRequestException('Algunos recursos no pertenecen a la carpeta especificada');
    }

    // Actualizar orderIndex según el nuevo orden
    const updatePromises = dto.resourceIds.map((resourceId, index) => {
      return this.resourceRepository.update(resourceId, { orderIndex: index + 1 });
    });

    await Promise.all(updatePromises);
  }

  // ========================================
  // SHARING OPERATIONS
  // ========================================

  async shareResource(id: string, dto: ShareLessonResourceDto, userId: string): Promise<LessonResourceShare> {
    const resource = await this.getResourceById(id, userId);

    // Solo el creador puede compartir
    if (resource.createdById !== userId && !(await this.isAdmin(userId))) {
      throw new ForbiddenException('Solo el creador puede compartir este recurso');
    }

    const students = await this.getStudentsForAssignment(
      resource.lessonFolder.workspace.subjectAssignmentId,
    );
    if (!students.some((student) => student.user?.id === dto.sharedWithId)) {
      throw new ForbiddenException('Solo puedes compartir con alumnado de esta asignación');
    }

    // Verificar que no existe ya un share activo
    const existingShare = await this.shareRepository.findOne({
      where: {
        resourceId: id,
        sharedWithId: dto.sharedWithId
      }
    });

    if (existingShare && existingShare.isActive) {
      throw new BadRequestException('El recurso ya está compartido con este usuario');
    }

    const share = this.shareRepository.create({
      resourceId: id,
      sharedWithId: dto.sharedWithId,
      sharedById: userId,
      permissionLevel: dto.permissionLevel,
      expiresAt: dto.expiresAt,
    });

    // Registrar acción de compartir
    await this.logResourceAccess(id, userId, 'share');

    return await this.shareRepository.save(share);
  }

  async unshareResource(id: string, sharedWithId: string, userId: string): Promise<void> {
    const resource = await this.getResourceById(id, userId);

    // Solo el creador puede quitar el compartir
    if (resource.createdById !== userId && !(await this.isAdmin(userId))) {
      throw new ForbiddenException('Solo el creador puede quitar el compartir');
    }

    const share = await this.shareRepository.findOne({
      where: {
        resourceId: id,
        sharedWithId,
        sharedById: userId
      }
    });

    if (!share) {
      throw new NotFoundException('Compartir no encontrado');
    }

    await this.shareRepository.remove(share);
  }

  async getWorkspaceStudents(workspaceId: string, userId: string) {
    const workspace = await this.getWorkspaceById(workspaceId, userId);
    const students = await this.getStudentsForAssignment(workspace.subjectAssignmentId);
    return students
      .filter((student) => student.user?.isActive !== false)
      .map((student) => ({
        id: student.id,
        userId: student.user?.id,
        enrollmentNumber: student.enrollmentNumber,
        name: `${student.user?.profile?.firstName || ''} ${student.user?.profile?.lastName || ''}`.trim(),
      }))
      .filter((student) => student.userId)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  async getResourceAudience(id: string, userId: string) {
    const resource = await this.getEditableResource(id, userId);
    const students = await this.getStudentsForAssignment(
      resource.lessonFolder.workspace.subjectAssignmentId,
    );
    const byUserId = new Map(students.map((student) => [student.user?.id, student]));
    const shares = await this.shareRepository.find({ where: { resourceId: id } });
    const selectedStudentIds = shares
      .filter((share) => share.isActive && byUserId.has(share.sharedWithId))
      .map((share) => byUserId.get(share.sharedWithId)!.id);

    return {
      mode: resource.visibility === LessonResourceVisibility.CLASS
        ? LessonResourceAudienceMode.GROUP
        : selectedStudentIds.length
          ? LessonResourceAudienceMode.SELECTED
          : LessonResourceAudienceMode.PRIVATE,
      selectedStudentIds,
      totalStudents: students.length,
    };
  }

  async setResourceAudience(id: string, dto: SetLessonResourceAudienceDto, userId: string) {
    const resource = await this.getEditableResource(id, userId);
    const students = await this.getStudentsForAssignment(
      resource.lessonFolder.workspace.subjectAssignmentId,
    );
    const studentById = new Map(students.map((student) => [student.id, student]));
    const requestedIds = [...new Set(dto.studentIds || [])];

    if (dto.mode === LessonResourceAudienceMode.SELECTED && requestedIds.length === 0) {
      throw new BadRequestException('Selecciona al menos un alumno');
    }
    const invalidIds = requestedIds.filter((studentId) => !studentById.has(studentId));
    if (invalidIds.length) {
      throw new ForbiddenException('Solo puedes compartir con alumnado de esta asignación');
    }

    const eligibleUserIds = students.map((student) => student.user?.id).filter(Boolean) as string[];
    await this.resourceRepository.manager.transaction(async (manager) => {
      const visibility = dto.mode === LessonResourceAudienceMode.GROUP
        ? LessonResourceVisibility.CLASS
        : LessonResourceVisibility.PRIVATE;
      await manager.update(LessonResource, id, { visibility });

      if (eligibleUserIds.length) {
        await manager.delete(LessonResourceShare, {
          resourceId: id,
          sharedWithId: In(eligibleUserIds),
        });
      }

      if (dto.mode === LessonResourceAudienceMode.SELECTED) {
        const shares = requestedIds.map((studentId) => manager.create(LessonResourceShare, {
          resourceId: id,
          sharedWithId: studentById.get(studentId)!.user.id,
          sharedById: userId,
          permissionLevel: 'view',
          isEnabled: true,
        }));
        await manager.save(shares);
      }
    });

    await this.logResourceAccess(id, userId, 'audience_update');
    return this.getResourceAudience(id, userId);
  }

  private async getEditableResource(id: string, userId: string): Promise<LessonResource> {
    const resource = await this.resourceRepository.findOne({
      where: { id },
      relations: [
        'lessonFolder',
        'lessonFolder.workspace',
        'lessonFolder.workspace.subjectAssignment',
      ],
    });
    if (!resource) throw new NotFoundException('Recurso no encontrado');
    if (resource.createdById !== userId && !(await this.isAdmin(userId))) {
      throw new ForbiddenException('No puedes gestionar este recurso');
    }
    return resource;
  }

  private async getStudentsForAssignment(subjectAssignmentId: string): Promise<Student[]> {
    if (!subjectAssignmentId) return [];
    const assignment = await this.subjectAssignmentRepository.findOne({
      where: { id: subjectAssignmentId },
      relations: [
        'students', 'students.user', 'students.user.profile',
        'classGroup', 'classGroup.students', 'classGroup.students.user', 'classGroup.students.user.profile',
        'classGroups', 'classGroups.students', 'classGroups.students.user', 'classGroups.students.user.profile',
      ],
    });
    if (!assignment) throw new NotFoundException('Asignación docente no encontrada');
    const unique = new Map<string, Student>();
    for (const student of assignment.students || []) unique.set(student.id, student);
    for (const student of assignment.classGroup?.students || []) unique.set(student.id, student);
    for (const group of assignment.classGroups || []) {
      for (const student of group.students || []) unique.set(student.id, student);
    }
    return [...unique.values()];
  }

  // ========================================
  // HELPER METHODS
  // ========================================

  private async checkResourceAccess(resource: LessonResource, userId: string): Promise<void> {
    // Es el creador
    if (resource.createdById === userId) {
      return;
    }

    // Verificar si está compartido conmigo
    const share = await this.shareRepository.findOne({
      where: {
        resourceId: resource.id,
        sharedWithId: userId
      }
    });

    if (share && share.isActive) {
      return;
    }

    // Verificar permisos por visibilidad
    switch (resource.visibility) {
      case LessonResourceVisibility.PUBLIC:
        return; // Acceso público
      
      case LessonResourceVisibility.CLASS:
        if (resource.lessonFolder?.workspace &&
            await this.canAccessWorkspace(resource.lessonFolder.workspace, userId)) {
          return;
        }
        break;
      
      case LessonResourceVisibility.SCHOOL:
        if (await this.userRepository.exist({ where: { id: userId, isActive: true } })) {
          return;
        }
        break;
      
      case LessonResourceVisibility.PRIVATE:
      default:
        break;
    }

    throw new ForbiddenException('No tienes permisos para acceder a este recurso');
  }

  private async getAccessibleWorkspaceIds(userId: string): Promise<string[]> {
    const workspaces = await this.workspaceRepository.find({
      // Historical libraries no longer have a live subject assignment. Their
      // owner is therefore the only authoritative access link and must be
      // loaded for this second permission check. Omitting it made the
      // workspace card visible to its teacher while all of its lesson folders
      // were filtered out as if they belonged to somebody else.
      select: ['id', 'subjectAssignmentId', 'ownerUserId'],
    });
    const checks = await Promise.all(
      workspaces.map(async (workspace) =>
        (await this.canAccessWorkspace(workspace, userId)) ? workspace.id : null,
      ),
    );
    return checks.filter((id): id is string => Boolean(id));
  }

  private async canAccessWorkspace(workspace: LessonWorkspace, userId: string): Promise<boolean> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
      select: ['id', 'role', 'isActive'],
    });
    if (!user?.isActive) return false;
    if (user.role === UserRole.ADMIN) return true;
    if (workspace.ownerUserId === userId || workspace.ownerUser?.id === userId) return true;

    const assignment = await this.subjectAssignmentRepository.findOne({
      where: { id: workspace.subjectAssignmentId || workspace.subjectAssignment?.id },
      relations: [
        'teacher',
        'teacher.user',
        'classGroup',
        'classGroup.students',
        'classGroup.students.user',
        'classGroups',
        'classGroups.students',
        'classGroups.students.user',
        'students',
        'students.user',
      ],
    });
    if (!assignment) return false;
    if (assignment.teacher?.user?.id === userId) return true;

    const assignedStudents = new Map<string, Student>();
    for (const student of assignment.students || []) assignedStudents.set(student.id, student);
    for (const student of assignment.classGroup?.students || []) assignedStudents.set(student.id, student);
    for (const group of assignment.classGroups || []) {
      for (const student of group.students || []) assignedStudents.set(student.id, student);
    }

    if (user.role === UserRole.STUDENT) {
      return [...assignedStudents.values()].some((student) => student.user?.id === userId);
    }
    if (user.role === UserRole.FAMILY) {
      const familyLinks = await this.familyStudentRepository
        .createQueryBuilder('fs')
        .innerJoin('fs.family', 'family')
        .where('(family.primaryContactId = :userId OR family.secondaryContactId = :userId)', { userId })
        .getMany();
      const childIds = new Set(familyLinks.map((link) => link.studentId));
      return [...assignedStudents.keys()].some((studentId) => childIds.has(studentId));
    }

    return false;
  }

  private getWorkspaceOwnerUserId(workspace: LessonWorkspace): string | null {
    return workspace.ownerUserId
      || workspace.ownerUser?.id
      || workspace.subjectAssignment?.teacher?.user?.id
      || null;
  }

  private async logResourceAccess(resourceId: string, userId: string, action: string, ipAddress?: string, userAgent?: string): Promise<void> {
    // Validar parámetros requeridos
    if (!resourceId || !userId || !action) {
      this.logger.warn(`⚠️ Skipping access log due to missing parameters: resourceId=${resourceId}, userId=${userId}, action=${action}`);
      return; // Don't throw error, just skip logging
    }

    try {
      const log = this.accessLogRepository.create({
        resourceId,
        userId,
        action,
        ipAddress,
        userAgent,
      });

      await this.accessLogRepository.save(log);
      this.logger.log(`✅ Access log created: resource=${resourceId}, user=${userId}, action=${action}`);
    } catch (error) {
      this.logger.error(`❌ Failed to create access log: resource=${resourceId}, user=${userId}, action=${action}`, error);
      // Silently fail to prevent breaking the main operation
      // Log access failures shouldn't break resource operations
    }
  }

  async updateResourceWithFileData(resourceId: string, fileData: {
    driveFileId: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    webViewLink: string;
    downloadLink: string;
  }): Promise<void> {
    await this.resourceRepository.update(resourceId, {
      driveFileId: fileData.driveFileId,
      fileName: fileData.fileName,
      fileSize: fileData.fileSize,
      mimeType: fileData.mimeType,
      webViewLink: fileData.webViewLink,
      downloadLink: fileData.downloadLink
    });
  }
}
