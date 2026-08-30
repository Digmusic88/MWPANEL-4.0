import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { Readable } from 'stream';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Like, In, Between, SelectQueryBuilder, DataSource } from 'typeorm';
import { StudentNote } from './entities/student-note.entity';
import { CreateStudentNoteDto } from './dto/create-student-note.dto';
import { UpdateStudentNoteDto } from './dto/update-student-note.dto';
import { NoteQueryDto } from './dto/note-query.dto';
import { UploadNoteFileDto } from './dto/upload-note-file.dto';
import { GoogleDriveService } from '../educational-resources/services/google-drive.service';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user.entity';
import { SharedNote, SharedNoteStatus } from './entities/shared-note.entity';
import { StudentNotesConfig } from './entities/student-notes-config.entity';
import { FamilyAccessService } from './services/family-access.service';
import { AccessAction } from './entities/family-access-log.entity';
import { CurrentAcademicYearService } from '../academic-years/current-academic-year.service';
import * as PptxGenModule from 'pptxgenjs';

const PptxGenJS: any = (PptxGenModule as any).default || PptxGenModule;

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  currentPage?: number;
  limit: number;
  totalPages: number;
}

export interface AudioStreamResult {
  stream: Readable;
  contentType: string;
  fileName: string;
}

@Injectable()
export class StudentNotesService {
  constructor(
    @InjectRepository(StudentNote)
    private noteRepository: Repository<StudentNote>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    @InjectRepository(StudentNotesConfig)
    private configRepository: Repository<StudentNotesConfig>,
    private googleDriveService: GoogleDriveService,
    private dataSource: DataSource,
    private currentAcademicYearService: CurrentAcademicYearService,
    @Inject(forwardRef(() => FamilyAccessService))
    private familyAccessService: FamilyAccessService,
  ) {}

  async createNote(
    authorId: string,
    createNoteDto: CreateStudentNoteDto,
  ): Promise<StudentNote> {
    const note = this.noteRepository.create({
      ...createNoteDto,
      authorId,
      tags: createNoteDto.tags?.join(', '),
      isPrivate: createNoteDto.isPrivate ?? true,
    });

    return await this.noteRepository.save(note);
  }

  async uploadFileNote(
    authorId: string,
    file: Express.Multer.File,
    uploadDto: UploadNoteFileDto,
  ): Promise<StudentNote> {
    try {
      // Validar tipo de archivo según el tipo de nota
      this.validateFileType(file, uploadDto.type);

      const academicYear =
        (await this.currentAcademicYearService.getCurrentName()) ||
        this.inferAcademicYearName(new Date());
      // Obtener nombre completo del usuario para carpeta legible
      const userFolderName = await this.getUserFolderName(authorId);
      
      const driveFile = await this.googleDriveService.uploadFile(
        file.buffer,
        file.originalname,
        file.mimetype,
        academicYear,
        'Student Notes', // educationalLevel
        userFolderName, // gradeLevel - ahora usa nombre completo
        uploadDto.type // subject
      );

      // Crear metadatos extendidos
      const metadata = {
        ...uploadDto.metadata,
        originalFileName: file.originalname,
        fileSize: file.size,
        mimeType: file.mimetype,
        uploadDate: new Date(),
      };

      // Crear la nota con el archivo
      const note = this.noteRepository.create({
        ...uploadDto,
        authorId,
        content: uploadDto.content || `Archivo adjunto: ${file.originalname}`,
        tags: uploadDto.tags?.join(', '),
        driveFileId: driveFile.fileId,
        webViewLink: driveFile.webViewLink,
        webContentLink: driveFile.downloadLink,
        metadata,
        isPrivate: uploadDto.isPrivate ?? true,
      });

      return await this.noteRepository.save(note);
    } catch (error) {
      throw new BadRequestException(
        `Error al subir el archivo: ${error.message}`,
      );
    }
  }

  private inferAcademicYearName(date: Date): string {
    const year = date.getFullYear();
    const startsThisCalendarYear = date.getMonth() >= 8;
    return startsThisCalendarYear ? `${year}-${year + 1}` : `${year - 1}-${year}`;
  }

  async getStudentNotes(
    authorId: string,
    queryDto: NoteQueryDto,
  ): Promise<PaginatedResult<StudentNote>> {
    const queryBuilder = this.noteRepository
      .createQueryBuilder('note')
      .leftJoinAndSelect('note.author', 'author')
      .leftJoinAndSelect('note.subject', 'subject')
      .leftJoinAndSelect('note.relatedResource', 'relatedResource')
      .where('note.authorId = :authorId', { authorId });

    // Aplicar filtros
    this.applyFilters(queryBuilder, queryDto);

    // Aplicar ordenamiento
    queryBuilder.orderBy(
      `note.${queryDto.sortBy}`,
      queryDto.sortOrder,
    );

    // Paginación
    const offset = (queryDto.page - 1) * queryDto.limit;
    queryBuilder.skip(offset).take(queryDto.limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      total,
      page: queryDto.page,
      limit: queryDto.limit,
      totalPages: Math.ceil(total / queryDto.limit),
    };
  }

  async getNoteById(id: string, user: User): Promise<StudentNote> {
    const note = await this.noteRepository.findOne({
      where: { id },
      relations: ['author', 'subject', 'relatedResource'],
    });

    if (!note) {
      throw new NotFoundException('Apunte no encontrado');
    }

    // Verificar permisos: solo el autor puede ver sus propios apuntes privados
    if (note.isPrivate && note.authorId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('No tienes permisos para ver este apunte');
    }

    // Incrementar contador de visualizaciones si es el autor
    if (note.authorId === user.id) {
      await this.noteRepository.update(id, { 
        viewCount: note.viewCount + 1 
      });
    }

    return note;
  }

  async updateNote(
    id: string,
    authorId: string,
    updateDto: UpdateStudentNoteDto,
  ): Promise<StudentNote> {
    const note = await this.findNoteByIdAndAuthor(id, authorId);

    // Procesar tags si se proporcionan
    const processedUpdateDto = { ...updateDto };
    if (updateDto.tags) {
      // Eliminar tags del DTO ya que lo procesaremos manualmente
      delete processedUpdateDto.tags;
    }

    const updatedNote = Object.assign(note, processedUpdateDto);
    
    if (updateDto.tags) {
      updatedNote.tagsArray = updateDto.tags as string[];
    }

    return await this.noteRepository.save(updatedNote);
  }

  async deleteNote(id: string, authorId: string): Promise<void> {
    
    const note = await this.findNoteByIdAndAuthor(id, authorId);

    // Si tiene archivo en Drive, eliminarlo también
    if (note.driveFileId) {
      try {
        await this.googleDriveService.deleteFile(note.driveFileId);
      } catch (error) {
      }
    } else {
    }
    await this.noteRepository.remove(note);
  }

  async toggleFavorite(id: string, authorId: string): Promise<StudentNote> {
    const note = await this.findNoteByIdAndAuthor(id, authorId);
    note.isFavorite = !note.isFavorite;
    return await this.noteRepository.save(note);
  }

  async getNotesStatistics(authorId: string): Promise<any> {
    try {
      
      const totalNotes = await this.noteRepository.count({
        where: { authorId },
      });

    const notesByType = await this.noteRepository
      .createQueryBuilder('note')
      .select('note.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .where('note.authorId = :authorId', { authorId })
      .groupBy('note.type')
      .getRawMany();

    const favoriteNotes = await this.noteRepository.count({
      where: { authorId, isFavorite: true },
    });

    const notesWithAttachments = await this.noteRepository.count({
      where: { authorId, driveFileId: 'IS NOT NULL' },
    });

    // Estadísticas de apuntes compartidos - inicializar variables fuera del try-catch
    let sentNotes = 0;
    let receivedNotes = 0;
    let uniqueClassmates = 0;
    
    try {
      const sharedNotesRepository = this.dataSource.getRepository(SharedNote);
    
      // Apuntes enviados por mí (que he compartido) - SOLO ACTIVOS
      sentNotes = await sharedNotesRepository.count({
        where: { 
          sharedById: authorId,
          status: SharedNoteStatus.ACTIVE 
        },
      });

      // Apuntes recibidos (compartidos conmigo) - SOLO ACTIVOS  
      receivedNotes = await sharedNotesRepository.count({
        where: { 
          sharedWithId: authorId,
          status: SharedNoteStatus.ACTIVE
        },
      });

      // Obtener compañeros de clase únicos con los que he compartido o que han compartido conmigo - SOLO ACTIVOS
      const sharedWithMe = await sharedNotesRepository
        .createQueryBuilder('shared')
        .select('DISTINCT shared.sharedById', 'userId')
        .where('shared.sharedWithId = :authorId', { authorId })
        .andWhere('shared.status = :status', { status: SharedNoteStatus.ACTIVE })
        .getRawMany();

      const sharedByMe = await sharedNotesRepository
        .createQueryBuilder('shared')
        .select('DISTINCT shared.sharedWithId', 'userId')
        .where('shared.sharedById = :authorId', { authorId })
        .andWhere('shared.status = :status', { status: SharedNoteStatus.ACTIVE })
        .getRawMany();

      // Combinar y obtener IDs únicos, excluyendo al propio usuario
      const allUserIds = new Set([
        ...sharedWithMe.map(item => item.userId),
        ...sharedByMe.map(item => item.userId)
      ]);
      allUserIds.delete(authorId);
      uniqueClassmates = allUserIds.size;
      
    } catch (sharedError) {
      // Keep defaults (already set to 0)
    }

    // Nº de profesores distintos que han compartido apuntes con este alumno (ACTIVOS)
    let teachers = 0;
    try {
      const sharedNotesRepository = this.dataSource.getRepository(SharedNote);
      const teacherStat = await sharedNotesRepository
        .createQueryBuilder('shared')
        .leftJoin('users', 'u', 'u.id = shared.sharedById')
        .select('COUNT(DISTINCT shared.sharedById)', 'count')
        .where('shared.sharedWithId = :authorId', { authorId })
        .andWhere('shared.status = :status', { status: SharedNoteStatus.ACTIVE })
        .andWhere('u.role = :role', { role: UserRole.TEACHER })
        .getRawOne();
      teachers = parseInt(teacherStat?.count) || 0;
    } catch (teacherErr) {
    }

    const result = {
      totalNotes,
      favoriteNotes,
      notesWithAttachments,
      notesByType: notesByType.reduce((acc, item) => {
        acc[item.type] = parseInt(item.count);
        return acc;
      }, {}),
      // Estadísticas de compartidos
      sharedStats: {
        sent: sentNotes,
        received: receivedNotes,
        classmates: uniqueClassmates,
        teachers: teachers,
      },
    };
    return result;
    } catch (error) {
      // Return basic statistics if shared notes fail
      const totalNotes = await this.noteRepository.count({
        where: { authorId },
      });
      
      const notesByType = await this.noteRepository
        .createQueryBuilder('note')
        .select('note.type', 'type')
        .addSelect('COUNT(*)', 'count')
        .where('note.authorId = :authorId', { authorId })
        .groupBy('note.type')
        .getRawMany();
        
      const favoriteNotes = await this.noteRepository.count({
        where: { authorId, isFavorite: true },
      });

      const notesWithAttachments = await this.noteRepository.count({
        where: { authorId, driveFileId: 'IS NOT NULL' },
      });

      return {
        totalNotes,
        favoriteNotes,
        notesWithAttachments,
        notesByType: notesByType.reduce((acc, item) => {
          acc[item.type] = parseInt(item.count);
          return acc;
        }, {}),
        // Return zero stats if there's an error
        sharedStats: {
          sent: 0,
          received: 0,
          classmates: 0,
          teachers: 0,
        },
      };
    }
  }

  async getDownloadUrl(id: string, authorId: string): Promise<string> {
    const note = await this.findNoteByIdAndAuthor(id, authorId);

    if (!note.driveFileId) {
      throw new BadRequestException('Esta nota no tiene archivo adjunto');
    }

    // Usar el método del servicio existente para obtener info del archivo
    const fileInfo = await this.googleDriveService.getTaskAttachmentInfo(note.driveFileId);
    return fileInfo.downloadLink;
  }

  async generatePowerPoint(note: StudentNote): Promise<Buffer> {
    try {
      const presentation = new PptxGenJS();
      presentation.layout = 'LAYOUT_WIDE';
      presentation.author = 'MW Panel';
      presentation.subject = note.title;
      presentation.title = note.title;
      presentation.company = 'Mundo World School';

      const titleSlide = presentation.addSlide();
      titleSlide.background = { color: 'EEF7F1' };
      titleSlide.addText(note.title || 'Apunte', {
        x: 0.8, y: 2.2, w: 11.7, h: 1,
        fontFace: 'Aptos Display', fontSize: 30, bold: true,
        color: '355B48', align: 'center', margin: 0,
      });

      const plainContent = String(note.content || 'Sin contenido disponible')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const chunks = plainContent.match(/.{1,900}(?:\s|$)/g) || [plainContent];
      for (const chunk of chunks) {
        const slide = presentation.addSlide();
        slide.background = { color: 'FFFFFF' };
        slide.addText(note.title || 'Apunte', {
          x: 0.65, y: 0.35, w: 12, h: 0.55,
          fontFace: 'Aptos Display', fontSize: 20, bold: true,
          color: '47735C', margin: 0,
        });
        slide.addShape(presentation.ShapeType.line, {
          x: 0.65, y: 1, w: 12, h: 0,
          line: { color: 'BFDCC9', width: 1.5 },
        });
        slide.addText(chunk.trim(), {
          x: 0.75, y: 1.25, w: 11.8, h: 5.7,
          fontFace: 'Aptos', fontSize: 18, color: '26372E',
          valign: 'top', margin: 0.08,
        });
      }

      const output = await presentation.write({ outputType: 'nodebuffer' });
      return Buffer.isBuffer(output) ? output : Buffer.from(output as ArrayBuffer);
    } catch (error) {
      throw new BadRequestException('Error al generar archivo PowerPoint: ' + error.message);
    }
  }

  async streamAudio(id: string, authorId: string): Promise<AudioStreamResult> {
    const note = await this.findNoteByIdAndAuthor(id, authorId);

    if (!note.driveFileId) {
      throw new BadRequestException('Esta nota no tiene archivo adjunto');
    }

    if (note.type !== 'voice') {
      throw new BadRequestException('Esta nota no es de tipo audio');
    }

    try {
      // Usar el servicio de Google Drive para descargar el archivo
      const fileStream = await this.googleDriveService.downloadTaskAttachment(note.driveFileId);
      
      // Determinar el tipo de contenido basado en la extensión del archivo
      let contentType = 'audio/mpeg'; // Default para MP3
      
      if (note.fileName) {
        const extension = note.fileName.toLowerCase().split('.').pop();
        switch (extension) {
          case 'mp3':
            contentType = 'audio/mpeg';
            break;
          case 'webm':
            contentType = 'audio/webm';
            break;
          case 'ogg':
            contentType = 'audio/ogg';
            break;
          case 'm4a':
            contentType = 'audio/mp4';
            break;
          case 'wav':
            contentType = 'audio/wav';
            break;
          default:
            contentType = 'audio/mpeg';
        }
      }

      return {
        stream: fileStream,
        contentType,
        fileName: note.fileName || `audio-${note.id}.mp3`,
      };
    } catch (error) {
      throw new BadRequestException('No se pudo obtener el archivo de audio');
    }
  }

  // Métodos privados auxiliares

  private async findNoteByIdAndAuthor(
    id: string,
    authorId: string,
  ): Promise<StudentNote> {
    const note = await this.noteRepository.findOne({
      where: { id, authorId },
      relations: ['author', 'subject', 'relatedResource'],
    });

    if (!note) {
      throw new NotFoundException(
        'Apunte no encontrado o no tienes permisos para acceder',
      );
    }

    return note;
  }

  private applyFilters(
    queryBuilder: SelectQueryBuilder<StudentNote>,
    queryDto: NoteQueryDto,
  ): void {
    if (queryDto.type) {
      queryBuilder.andWhere('note.type = :type', { type: queryDto.type });
    }

    if (queryDto.subjectId) {
      queryBuilder.andWhere('note.subjectId = :subjectId', {
        subjectId: queryDto.subjectId,
      });
    }

    if (queryDto.search) {
      queryBuilder.andWhere(
        '(note.title ILIKE :search OR note.content ILIKE :search)',
        { search: `%${queryDto.search}%` },
      );
    }

    if (queryDto.favorites) {
      queryBuilder.andWhere('note.isFavorite = :favorites', {
        favorites: queryDto.favorites,
      });
    }

    if (queryDto.startDate || queryDto.endDate) {
      const startDate = queryDto.startDate
        ? new Date(queryDto.startDate)
        : new Date('1900-01-01');
      const endDate = queryDto.endDate
        ? new Date(queryDto.endDate)
        : new Date();

      queryBuilder.andWhere('note.createdAt BETWEEN :startDate AND :endDate', {
        startDate,
        endDate,
      });
    }

    if (queryDto.tags) {
      const tagsArray = queryDto.tagsArray;
      if (tagsArray.length > 0) {
        const tagConditions = tagsArray.map(
          (_, index) => `note.tags ILIKE :tag${index}`,
        );
        const tagParameters = tagsArray.reduce((acc, tag, index) => {
          acc[`tag${index}`] = `%${tag}%`;
          return acc;
        }, {});

        queryBuilder.andWhere(
          `(${tagConditions.join(' OR ')})`,
          tagParameters,
        );
      }
    }
  }

  private validateFileType(file: Express.Multer.File, noteType: string): void {
    const allowedTypes = {
      voice: ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4'],
      drawing: ['image/png', 'image/jpeg', 'image/gif', 'image/webp'],
      mixed: ['*'], // Permite cualquier tipo
    };

    if (noteType === 'text') {
      throw new BadRequestException(
        'Las notas de texto no pueden tener archivos adjuntos',
      );
    }

    const allowed = allowedTypes[noteType] || [];
    if (allowed[0] !== '*' && !allowed.includes(file.mimetype)) {
      throw new BadRequestException(
        `Tipo de archivo no válido para notas de tipo ${noteType}`,
      );
    }

    // Validar tamaño (20MB máximo)
    const maxSize = 20 * 1024 * 1024; // 20MB
    if (file.size > maxSize) {
      throw new BadRequestException(
        'El archivo es demasiado grande (máximo 20MB)',
      );
    }
  }

  /**
   * Obtiene el nombre completo del usuario y lo limpia para usar como nombre de carpeta
   */
  private async getUserFolderName(userId: string): Promise<string> {
    try {
      
      const user = await this.userRepository.findOne({
        where: { id: userId },
        relations: ['profile']
      });

      if (!user) {
        return `User ${userId}`;
      }

      // Construir nombre completo
      let fullName = '';
      
      if (user.profile?.firstName && user.profile?.lastName) {
        fullName = `${user.profile.firstName} ${user.profile.lastName}`;
      } else if (user.profile?.firstName) {
        fullName = user.profile.firstName;
      } else {
        const emailName = user.email.split('@')[0];
        fullName = emailName;
      }

      // Limpiar caracteres especiales para compatibilidad con Google Drive
      const cleanName = fullName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') // Eliminar acentos
        .replace(/[^a-zA-Z0-9\s]/g, '') // Eliminar caracteres especiales
        .replace(/\s+/g, ' ') // Normalizar espacios
        .trim();
      return cleanName || `User ${userId}`;
    } catch (error) {
      return `User ${userId}`;
    }
  }

  /**
   * Stream general para cualquier tipo de archivo (audio, imagen, etc.)
   */
  async streamFile(id: string, authorId: string): Promise<AudioStreamResult> {
    const note = await this.findNoteByIdAndAuthor(id, authorId);
    if (!note.driveFileId) {
      throw new BadRequestException('Esta nota no tiene archivo adjunto');
    }

    try {
      // Usar el servicio de Google Drive para descargar el archivo
      const fileStream = await this.googleDriveService.downloadTaskAttachment(note.driveFileId);
      
      // Determinar el tipo de contenido basado en el tipo de nota y extensión del archivo
      let contentType = 'application/octet-stream'; // Default genérico
      
      if (note.type === 'voice') {
        contentType = 'audio/mpeg'; // Default para audio
        if (note.fileName) {
          const extension = note.fileName.toLowerCase().split('.').pop();
          switch (extension) {
            case 'mp3':
              contentType = 'audio/mpeg';
              break;
            case 'wav':
              contentType = 'audio/wav';
              break;
            case 'ogg':
              contentType = 'audio/ogg';
              break;
            case 'm4a':
              contentType = 'audio/mp4';
              break;
            default:
              contentType = 'audio/mpeg';
          }
        }
      } else if (note.type === 'drawing') {
        contentType = 'image/jpeg'; // Default para imágenes
        if (note.fileName) {
          const extension = note.fileName.toLowerCase().split('.').pop();
          switch (extension) {
            case 'jpg':
            case 'jpeg':
              contentType = 'image/jpeg';
              break;
            case 'png':
              contentType = 'image/png';
              break;
            case 'gif':
              contentType = 'image/gif';
              break;
            case 'webp':
              contentType = 'image/webp';
              break;
            default:
              contentType = 'image/jpeg';
          }
        }
      }

      return {
        stream: fileStream,
        contentType: contentType,
        fileName: note.fileName || `note-${id}`,
      };
    } catch (error) {
      throw new BadRequestException(`Error al acceder al archivo: ${error.message}`);
    }
  }

  /**
   * Stream para administradores - acceso a cualquier archivo sin verificar autor
   */
  async streamFileForAdmin(id: string): Promise<AudioStreamResult> {
    const note = await this.noteRepository.findOne({ 
      where: { id },
      relations: ['author', 'author.profile'] 
    });
    
    if (!note) {
      throw new NotFoundException('Apunte no encontrado');
    }
    
    if (!note.driveFileId) {
      throw new BadRequestException('Esta nota no tiene archivo adjunto');
    }

    try {
      // Usar el servicio de Google Drive para descargar el archivo
      const fileStream = await this.googleDriveService.downloadTaskAttachment(note.driveFileId);
      
      // Determinar el tipo de contenido basado en el tipo de nota y extensión del archivo
      let contentType = 'application/octet-stream'; // Default genérico
      
      if (note.type === 'voice') {
        contentType = 'audio/mpeg'; // Default para audio
        if (note.fileName) {
          const extension = note.fileName.toLowerCase().split('.').pop();
          switch (extension) {
            case 'mp3':
              contentType = 'audio/mpeg';
              break;
            case 'wav':
              contentType = 'audio/wav';
              break;
            case 'ogg':
              contentType = 'audio/ogg';
              break;
            case 'm4a':
              contentType = 'audio/mp4';
              break;
            default:
              contentType = 'audio/mpeg';
          }
        }
      } else if (note.type === 'drawing') {
        contentType = 'image/jpeg'; // Default para imágenes
        if (note.fileName) {
          const extension = note.fileName.toLowerCase().split('.').pop();
          switch (extension) {
            case 'jpg':
            case 'jpeg':
              contentType = 'image/jpeg';
              break;
            case 'png':
              contentType = 'image/png';
              break;
            case 'gif':
              contentType = 'image/gif';
              break;
            case 'webp':
              contentType = 'image/webp';
              break;
            default:
              contentType = 'image/jpeg';
          }
        }
      } else if (note.type === 'presentation') {
        // Presentaciones pueden ser varios tipos
        if (note.fileName) {
          const extension = note.fileName.toLowerCase().split('.').pop();
          switch (extension) {
            case 'pdf':
              contentType = 'application/pdf';
              break;
            case 'ppt':
            case 'pptx':
              contentType = 'application/vnd.ms-powerpoint';
              break;
            case 'odp':
              contentType = 'application/vnd.oasis.opendocument.presentation';
              break;
            default:
              contentType = 'application/pdf';
          }
        } else {
          contentType = 'application/pdf';
        }
      }

      return {
        stream: fileStream,
        contentType: contentType,
        fileName: note.fileName || `note-${id}`,
      };
    } catch (error) {
      throw new BadRequestException(`Error al acceder al archivo: ${error.message}`);
    }
  }

  // ADMIN METHODS FOR PHASE 1 IMPLEMENTATION

  /**
   * Admin: Obtener estadísticas globales del sistema de apuntes
   */
  async getAdminDashboardStats(): Promise<any> {
    const totalNotes = await this.noteRepository.count();
    const totalUsers = await this.userRepository.count({
      where: { role: UserRole.STUDENT }
    });

    const notesByType = await this.noteRepository
      .createQueryBuilder('note')
      .select('note.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .groupBy('note.type')
      .getRawMany();

    const activeNotesToday = await this.noteRepository.count({
      where: {
        createdAt: Between(
          new Date(new Date().setHours(0, 0, 0, 0)),
          new Date(new Date().setHours(23, 59, 59, 999))
        )
      }
    });

    const notesWithAttachments = await this.noteRepository.count({
      where: {
        driveFileId: 'IS NOT NULL' as any
      }
    });

    const favoriteNotesCount = await this.noteRepository.count({
      where: { isFavorite: true }
    });

    // Estadísticas de apuntes compartidos
    let sharedNotesStats = {
      totalShared: 0,
      activeShares: 0,
      uniqueSharedWith: 0
    };

    try {
      const sharedNotesRepository = this.dataSource.getRepository(SharedNote);
      
      sharedNotesStats.totalShared = await sharedNotesRepository.count();
      sharedNotesStats.activeShares = await sharedNotesRepository.count({
        where: { status: SharedNoteStatus.ACTIVE }
      });

      const uniqueUsers = await sharedNotesRepository
        .createQueryBuilder('shared')
        .select('COUNT(DISTINCT shared.sharedWithId)', 'count')
        .getRawOne();
      
      sharedNotesStats.uniqueSharedWith = parseInt(uniqueUsers.count || '0');
    } catch (error) {
    }

    // Top usuarios más activos (por número de apuntes)
    const topUsers = await this.noteRepository
      .createQueryBuilder('note')
      .select('note.authorId', 'userId')
      .addSelect('COUNT(*)', 'noteCount')
      .leftJoin('note.author', 'user')
      .leftJoin('user.profile', 'profile')
      .addSelect('user.email', 'userEmail')
      .addSelect('profile.firstName', 'firstName')
      .addSelect('profile.lastName', 'lastName')
      .groupBy('note.authorId, user.email, profile.firstName, profile.lastName')
      .orderBy('COUNT(*)', 'DESC')
      .limit(10)
      .getRawMany();

    return {
      overview: {
        totalNotes,
        totalUsers,
        activeNotesToday,
        notesWithAttachments,
        favoriteNotesCount,
        ...sharedNotesStats
      },
      notesByType: notesByType.reduce((acc, item) => {
        acc[item.type] = parseInt(item.count);
        return acc;
      }, {}),
      topUsers: topUsers.map(user => ({
        userId: user.userId,
        email: user.userEmail,
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        fullName: user.firstName && user.lastName 
          ? `${user.firstName} ${user.lastName}`.trim()
          : user.firstName || user.userEmail.split('@')[0],
        noteCount: parseInt(user.noteCount)
      }))
    };
  }

  /**
   * Admin: Obtener analytics avanzados del sistema
   */
  async getAdminAnalytics(period: 'week' | 'month' | 'year' = 'month'): Promise<any> {
    const now = new Date();
    let startDate: Date;

    switch (period) {
      case 'week':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
      default: // month
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    // Evolución temporal de creación de apuntes
    const notesOverTime = await this.noteRepository
      .createQueryBuilder('note')
      .select('DATE(note.createdAt)', 'date')
      .addSelect('COUNT(*)', 'count')
      .where('note.createdAt >= :startDate', { startDate })
      .groupBy('DATE(note.createdAt)')
      .orderBy('DATE(note.createdAt)', 'ASC')
      .getRawMany();

    // Usuarios más productivos en el período
    const productiveUsers = await this.noteRepository
      .createQueryBuilder('note')
      .select('note.authorId', 'userId')
      .addSelect('COUNT(*)', 'noteCount')
      .leftJoin('note.author', 'user')
      .leftJoin('user.profile', 'profile')
      .addSelect('COALESCE(profile.firstName, user.email)', 'userName')
      .where('note.createdAt >= :startDate', { startDate })
      .groupBy('note.authorId, profile.firstName, user.email')
      .orderBy('COUNT(*)', 'DESC')
      .limit(15)
      .getRawMany();

    // Análisis de tipos de contenido
    const contentTypeAnalysis = await this.noteRepository
      .createQueryBuilder('note')
      .select('note.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .addSelect('AVG(note.viewCount)', 'avgViews')
      .where('note.createdAt >= :startDate', { startDate })
      .groupBy('note.type')
      .getRawMany();

    // Análisis de engagement (favoritos, visualizaciones)
    const engagementStats = await this.noteRepository
      .createQueryBuilder('note')
      .select([
        'AVG(CAST(note.viewCount as DECIMAL)) as avgViews',
        'COUNT(CASE WHEN note.isFavorite = true THEN 1 END) as favoriteCount',
        'COUNT(*) as totalNotes',
        'MAX(note.viewCount) as maxViews'
      ])
      .where('note.createdAt >= :startDate', { startDate })
      .getRawOne();

    return {
      period,
      dateRange: {
        start: startDate.toISOString(),
        end: now.toISOString()
      },
      timeline: notesOverTime.map(item => ({
        date: item.date,
        count: parseInt(item.count)
      })),
      topUsers: productiveUsers.map(user => ({
        userId: user.userId,
        name: user.userName,
        noteCount: parseInt(user.noteCount)
      })),
      contentTypes: contentTypeAnalysis.map(item => ({
        type: item.type,
        count: parseInt(item.count),
        averageViews: parseFloat(item.avgViews || '0')
      })),
      engagement: {
        averageViews: parseFloat(engagementStats.avgViews || '0'),
        favoriteRate: (parseInt(engagementStats.favoriteCount || '0') / parseInt(engagementStats.totalNotes || '1')) * 100,
        maxViews: parseInt(engagementStats.maxViews || '0'),
        totalNotes: parseInt(engagementStats.totalNotes || '0')
      }
    };
  }

  /**
   * Admin: Obtener todos los apuntes del sistema con filtros
   */
  async getAllNotesForAdmin(query: any = {}): Promise<PaginatedResult<StudentNote>> {
    const { 
      page: pageParam = 1, 
      limit: limitParam = 20, 
      search, 
      type, 
      authorId, 
      sortBy = 'createdAt', 
      sortOrder = 'DESC' 
    } = query;
    
    // Convertir a números
    const page = typeof pageParam === 'number' ? pageParam : parseInt(pageParam?.toString() || '1', 10) || 1;
    const limit = typeof limitParam === 'number' ? limitParam : parseInt(limitParam?.toString() || '20', 10) || 20;

    const queryBuilder = this.noteRepository
      .createQueryBuilder('note')
      .leftJoinAndSelect('note.author', 'author')
      .leftJoinAndSelect('author.profile', 'profile')
      .leftJoinAndSelect('note.subject', 'subject');

    // Aplicar filtros
    if (search) {
      queryBuilder.andWhere(
        '(note.title ILIKE :search OR note.content ILIKE :search OR author.email ILIKE :search)',
        { search: `%${search}%` }
      );
    }

    if (type) {
      queryBuilder.andWhere('note.type = :type', { type });
    }

    if (authorId) {
      queryBuilder.andWhere('note.authorId = :authorId', { authorId });
    }

    // Aplicar ordenamiento
    queryBuilder.orderBy(`note.${sortBy}`, sortOrder as 'ASC' | 'DESC');

    // Aplicar paginación
    const offset = (page - 1) * limit;
    queryBuilder.skip(offset).take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Admin: Eliminar forzosamente un apunte (incluye archivos asociados)
   */
  async forceDeleteNote(id: string): Promise<void> {
    const note = await this.noteRepository.findOne({
      where: { id },
      relations: ['author']
    });

    if (!note) {
      throw new NotFoundException('Apunte no encontrado');
    }

    // Eliminar archivo de Google Drive si existe
    if (note.driveFileId) {
      try {
        await this.googleDriveService.deleteFile(note.driveFileId);
      } catch (error) {
        // Continuar con la eliminación de la nota aunque falle el archivo
      }
    }

    // Eliminar apuntes compartidos relacionados
    try {
      const sharedNotesRepository = this.dataSource.getRepository(SharedNote);
      await sharedNotesRepository.delete({ noteId: id });
    } catch (error) {
    }

    // Eliminar la nota
    await this.noteRepository.remove(note);
  }

  /**
   * Admin: Actualizar configuración del sistema de apuntes
   */
  async updateSystemSettings(settings: any): Promise<any> {
    const allowedSettings = {
      maxFileSize: settings.maxFileSize || 20, // MB
      allowedFileTypes: settings.allowedFileTypes || ['image/*', 'audio/*'],
      enableSharing: settings.enableSharing !== false,
      maxNotesPerUser: settings.maxNotesPerUser || 1000,
      autoDeleteAfterDays: settings.autoDeleteAfterDays || null,
      moderationEnabled: settings.moderationEnabled || false
    };

    try {
      // Asegurar que la tabla existe
      await this.ensureConfigTableExists();
      
      // Actualizar cada configuración en la base de datos
      const updatedConfigs = [];
      
      for (const [key, value] of Object.entries(allowedSettings)) {
        let configValue: string;
        let configType: 'string' | 'number' | 'boolean' | 'json';

        // Determinar el tipo y convertir a string para almacenar
        if (typeof value === 'boolean') {
          configValue = value.toString();
          configType = 'boolean';
        } else if (typeof value === 'number') {
          configValue = value.toString();
          configType = 'number';
        } else if (Array.isArray(value)) {
          configValue = JSON.stringify(value);
          configType = 'json';
        } else if (value === null) {
          configValue = 'null';
          configType = 'json';
        } else {
          configValue = String(value);
          configType = 'string';
        }

        // Buscar configuración existente o crear nueva
        let config = await this.configRepository.findOne({ 
          where: { key } 
        });

        if (config) {
          // Actualizar existente
          config.value = configValue;
          config.type = configType;
          config.updatedAt = new Date();
        } else {
          // Crear nueva
          config = this.configRepository.create({
            key,
            value: configValue,
            type: configType,
            description: this.getConfigDescription(key)
          });
        }

        const savedConfig = await this.configRepository.save(config);
        updatedConfigs.push(savedConfig);
      }

      return {
        success: true,
        message: 'Configuración actualizada correctamente',
        settings: allowedSettings,
        updatedConfigs: updatedConfigs.length,
        updatedAt: new Date().toISOString()
      };

    } catch (error) {
      throw new BadRequestException('Error al actualizar la configuración del sistema');
    }
  }

  /**
   * Admin: Obtener configuración actual del sistema
   */
  async getSystemSettings(): Promise<any> {
    try {
      // Intentar crear la tabla si no existe
      await this.ensureConfigTableExists();
      
      const configs = await this.configRepository.find();
      const settings: any = {};

      for (const config of configs) {
        let value: any;

        // Convertir de string según el tipo
        switch (config.type) {
          case 'boolean':
            value = config.value === 'true';
            break;
          case 'number':
            value = parseFloat(config.value);
            break;
          case 'json':
            try {
              value = JSON.parse(config.value);
            } catch {
              value = config.value === 'null' ? null : config.value;
            }
            break;
          default:
            value = config.value;
        }

        settings[config.key] = value;
      }

      // Valores por defecto si no existen en BD
      const defaultSettings = {
        maxFileSize: 20,
        allowedFileTypes: ['image/*', 'audio/*'],
        enableSharing: true,
        maxNotesPerUser: 1000,
        autoDeleteAfterDays: null,
        moderationEnabled: false
      };

      return {
        success: true,
        settings: { ...defaultSettings, ...settings },
        lastUpdated: configs.length > 0 
          ? Math.max(...configs.map(c => c.updatedAt.getTime()))
          : null
      };

    } catch (error) {
      
      // Si falla, devolver configuración por defecto
      const defaultSettings = {
        maxFileSize: 20,
        allowedFileTypes: ['image/*', 'audio/*'],
        enableSharing: true,
        maxNotesPerUser: 1000,
        autoDeleteAfterDays: null,
        moderationEnabled: false
      };

      return {
        success: true,
        settings: defaultSettings,
        lastUpdated: null,
        warning: 'Using default settings - database table not available'
      };
    }
  }

  /**
   * Asegurar que la tabla de configuración existe
   */
  private async ensureConfigTableExists(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS student_notes_config (
          id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
          config_key varchar(100) UNIQUE NOT NULL,
          config_value text NOT NULL,
          config_type varchar(20) DEFAULT 'string' NOT NULL,
          description text,
          created_at timestamp DEFAULT CURRENT_TIMESTAMP,
          updated_at timestamp DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS "IDX_student_notes_config_key" ON student_notes_config (config_key);
      `);

      // Insertar valores por defecto si no existen
      await this.dataSource.query(`
        INSERT INTO student_notes_config (config_key, config_value, config_type, description) 
        SELECT * FROM (VALUES
          ('maxFileSize', '20', 'number', 'Tamaño máximo de archivo en MB'),
          ('allowedFileTypes', '["image/*", "audio/*"]', 'json', 'Tipos de archivo permitidos'),
          ('enableSharing', 'true', 'boolean', 'Permitir compartir apuntes'),
          ('maxNotesPerUser', '1000', 'number', 'Máximo de apuntes por usuario'),
          ('autoDeleteAfterDays', 'null', 'json', 'Eliminar automáticamente después de N días'),
          ('moderationEnabled', 'false', 'boolean', 'Activar moderación de contenido')
        ) AS t(config_key, config_value, config_type, description)
        WHERE NOT EXISTS (SELECT 1 FROM student_notes_config WHERE student_notes_config.config_key = t.config_key);
      `);
    } catch (error) {
      // No lanzar error aquí para permitir que el sistema funcione con defaults
    }
  }

  /**
   * Obtener descripción de configuración por clave
   */
  private getConfigDescription(key: string): string {
    const descriptions: { [key: string]: string } = {
      maxFileSize: 'Tamaño máximo de archivo en MB',
      allowedFileTypes: 'Tipos de archivo permitidos',
      enableSharing: 'Permitir compartir apuntes',
      maxNotesPerUser: 'Máximo de apuntes por usuario',
      autoDeleteAfterDays: 'Eliminar automáticamente después de N días',
      moderationEnabled: 'Activar moderación de contenido'
    };
    
    return descriptions[key] || 'Configuración del sistema';
  }

  // ========================================
  // MÉTODOS FAMILIARES: Acceso de padres a apuntes de hijos
  // ========================================

  /**
   * Verificar que un usuario familia tiene acceso a un estudiante hijo
   */
  private async verifyFamilyStudentAccess(familyUserId: string, studentId: string): Promise<void> {
    const access = await this.dataSource.query(`
      SELECT fs.id
      FROM family_students fs
      INNER JOIN families f ON f.id = fs."familyId"
      WHERE (f."primaryContactId" = $1 OR f."secondaryContactId" = $1)
      AND fs."studentId" = $2
    `, [familyUserId, studentId]);

    if (!access || access.length === 0) {
      throw new NotFoundException('No tienes acceso a los apuntes de este estudiante');
    }
  }

  /**
   * Obtener todos los IDs de estudiantes hijos de una familia
   */
  private async getFamilyStudentIds(familyUserId: string): Promise<string[]> {
    const result = await this.dataSource.query(`
      SELECT fs."studentId"
      FROM family_students fs
      INNER JOIN families f ON f.id = fs."familyId"
      WHERE f."primaryContactId" = $1 OR f."secondaryContactId" = $1
    `, [familyUserId]);

    return result.map(row => row.studentId);
  }

  /**
   * Obtener todos los IDs de usuarios (para apuntes) de los hijos de una familia
   */
  private async getFamilyChildrenUserIds(familyUserId: string): Promise<string[]> {
    const result = await this.dataSource.query(`
      SELECT s."userId"
      FROM family_students fs
      INNER JOIN families f ON f.id = fs."familyId"
      INNER JOIN students s ON s.id = fs."studentId"
      WHERE f."primaryContactId" = $1 OR f."secondaryContactId" = $1
    `, [familyUserId]);
    return result.map(row => row.userId);
  }

  /**
   * Family: Obtener apuntes de todos los hijos con controles parentales aplicados
   */
  async getChildrenNotesForFamily(
    familyUserId: string, 
    query: { page?: number; limit?: number; type?: string; childId?: string; search?: string; subject?: string } = {}
  ): Promise<PaginatedResult<StudentNote>> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    let userIds = await this.getFamilyChildrenUserIds(familyUserId);

    if (query.childId) {
      await this.verifyFamilyStudentAccess(familyUserId, query.childId);
      const child = await this.dataSource.query(
        'SELECT "userId" FROM students WHERE id = $1',
        [query.childId],
      );
      userIds = child.length ? [child[0].userId] : [];
    }
      
    if (userIds.length === 0) {
      return { data: [], total: 0, page, currentPage: page, limit, totalPages: 0 };
    }

    const queryBuilder = this.noteRepository
      .createQueryBuilder('note')
      .leftJoinAndSelect('note.author', 'author')
      .leftJoinAndSelect('author.profile', 'profile')
      .leftJoinAndSelect('note.subject', 'subject')
      .where('note.authorId IN (:...userIds)', { userIds })
      .orderBy('note.createdAt', 'DESC');

    if (query.type) {
      queryBuilder.andWhere('note.type = :type', { type: query.type });
    }
    if (query.subject) {
      queryBuilder.andWhere('subject.id = :subjectId', { subjectId: query.subject });
    }
    if (query.search?.trim()) {
      queryBuilder.andWhere(
        '(LOWER(note.title) LIKE :search OR LOWER(note.content) LIKE :search)',
        { search: `%${query.search.trim().toLowerCase()}%` },
      );
    }

    const allNotes = await queryBuilder.getMany();
    const filteredNotes = await this.familyAccessService.filterNotesForFamily(allNotes, familyUserId);

    const total = filteredNotes.length;
    const totalPages = Math.ceil(total / limit);
    const skip = (page - 1) * limit;

    return {
      data: filteredNotes.slice(skip, skip + limit),
      total,
      page,
      currentPage: page,
      limit,
      totalPages,
    };
  }

  /**
   * Family: Obtener apuntes de un hijo específico
   */
  async getChildNotesForFamily(
    familyUserId: string,
    childId: string,
    query: { page?: number; limit?: number; type?: string } = {}
  ): Promise<PaginatedResult<StudentNote>> {
    return this.getChildrenNotesForFamily(familyUserId, { ...query, childId });
  }

  /**
   * Family: Ver apunte específico de un hijo con controles parentales
   */
  async getChildNoteForFamily(familyUserId: string, noteId: string): Promise<StudentNote> {
    const note = await this.noteRepository.findOne({
      where: { id: noteId },
      relations: [
        'author',
        'author.profile',
        'subject'
      ],
    });

    if (!note) {
      throw new NotFoundException('Apunte no encontrado');
    }

    // Verificar que la familia tiene acceso al estudiante
    // Primero convertir userId a studentId
    const studentResult = await this.dataSource.query(`
      SELECT id FROM students WHERE "userId" = $1
    `, [note.authorId]);
    
    if (studentResult.length === 0) {
      throw new NotFoundException('El autor de la nota no es un estudiante');
    }
    
    const studentId = studentResult[0].id;
    await this.verifyFamilyStudentAccess(familyUserId, studentId);

    // Aplicar controles parentales para el acceso específico a esta nota
    const accessValidation = await this.familyAccessService.validateNoteAccess(
      noteId, 
      familyUserId, 
      AccessAction.VIEW
    );

    if (!accessValidation.allowed) {
      throw new ForbiddenException(
        accessValidation.reason || 'Acceso denegado por controles parentales'
      );
    }

    // Incrementar visualizaciones solo si el acceso es permitido
    note.viewCount += 1;
    await this.noteRepository.save(note);

    return note;
  }

  /**
   * Family: Stream de archivo para familias con controles parentales
   */
  async streamFileForFamily(familyUserId: string, noteId: string): Promise<{
    stream: any;
    contentType: string;
    fileName: string;
  }> {
    const note = await this.noteRepository.findOne({
      where: { id: noteId },
      relations: ['author'],
    });

    if (!note) {
      throw new NotFoundException('Apunte no encontrado');
    }

    if (!note.driveFileId) {
      throw new BadRequestException('Este apunte no tiene archivo adjunto');
    }

    // Verificar que la familia tiene acceso al estudiante
    // Primero convertir userId a studentId
    const studentResult = await this.dataSource.query(`
      SELECT id FROM students WHERE "userId" = $1
    `, [note.authorId]);
    
    if (studentResult.length === 0) {
      throw new NotFoundException('El autor de la nota no es un estudiante');
    }
    
    const studentId = studentResult[0].id;
    await this.verifyFamilyStudentAccess(familyUserId, studentId);

    // Aplicar controles parentales para visualización de archivos (streaming)
    const accessValidation = await this.familyAccessService.validateNoteAccess(
      noteId, 
      familyUserId, 
      AccessAction.VIEW
    );

    if (!accessValidation.allowed) {
      throw new ForbiddenException(
        accessValidation.reason || 'Visualización denegada por controles parentales'
      );
    }

    // Usar el método existente de Google Drive
    const fileInfo = await this.googleDriveService.getFileInfo(note.driveFileId);
    const fileStream = await this.googleDriveService.downloadFile(note.driveFileId);

    return {
      stream: fileStream,
      contentType: fileInfo.mimeType || 'application/octet-stream',
      fileName: fileInfo.name || `archivo_${noteId}`,
    };
  }

  /**
   * Family: Analytics de apuntes de los hijos
   */
  async getChildrenAnalyticsForFamily(
    familyUserId: string, 
    period: 'week' | 'month' | 'year' = 'month'
  ): Promise<any> {
    const studentIds = await this.getFamilyStudentIds(familyUserId);
    
    if (studentIds.length === 0) {
      return {
        period,
        children: [],
        summary: {
          totalNotes: 0,
          totalChildren: 0,
          averageNotesPerChild: 0,
          mostActiveChild: null
        },
        timeline: [],
        contentTypes: []
      };
    }

    // Convertir studentIds a userIds para las consultas de notas
    const userIds = await this.getFamilyChildrenUserIds(familyUserId);
    
    if (userIds.length === 0) {
      return {
        period,
        children: [],
        summary: {
          totalNotes: 0,
          totalChildren: 0,
          averageNotesPerChild: 0,
          mostActiveChild: null
        },
        timeline: [],
        contentTypes: []
      };
    }

    const now = new Date();
    let startDate: Date;

    switch (period) {
      case 'week':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case 'year':
        startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        break;
      default: // month
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    // Analytics por hijo
    const childrenAnalytics = await Promise.all(
      userIds.map(async (userId) => {
        const student = await this.dataSource.query(`
          SELECT 
            u.id as user_id,
            p."firstName" || ' ' || p."lastName" as name,
            COUNT(sn.id) as note_count
          FROM users u
          INNER JOIN user_profiles p ON p."userId" = u.id
          LEFT JOIN student_notes sn ON sn."authorId" = u.id 
            AND sn."createdAt" >= $2
          WHERE u.id = $1
          GROUP BY u.id, p."firstName", p."lastName"
        `, [userId, startDate]);

        return student[0] || { user_id: userId, name: 'Estudiante', note_count: 0 };
      })
    );

    // Timeline de actividad
    const timeline = await this.noteRepository
      .createQueryBuilder('note')
      .select('DATE(note.createdAt)', 'date')
      .addSelect('COUNT(*)', 'count')
      .where('note.authorId IN (:...userIds)', { userIds })
      .andWhere('note.createdAt >= :startDate', { startDate })
      .groupBy('DATE(note.createdAt)')
      .orderBy('DATE(note.createdAt)', 'ASC')
      .getRawMany();

    // Tipos de contenido
    const contentTypes = await this.noteRepository
      .createQueryBuilder('note')
      .select('note.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .where('note.authorId IN (:...userIds)', { userIds })
      .andWhere('note.createdAt >= :startDate', { startDate })
      .groupBy('note.type')
      .getRawMany();

    const totalNotes = parseInt(childrenAnalytics.reduce((sum, child) => sum + parseInt(child.note_count), 0));
    const mostActiveChild = childrenAnalytics.reduce((max, child) => 
      parseInt(child.note_count) > parseInt(max.note_count) ? child : max
    );

    return {
      period,
      dateRange: {
        start: startDate.toISOString(),
        end: now.toISOString()
      },
      children: childrenAnalytics.map(child => ({
        studentId: child.user_id,
        name: child.name,
        noteCount: parseInt(child.note_count)
      })),
      summary: {
        totalNotes,
        totalChildren: userIds.length,
        averageNotesPerChild: userIds.length > 0 ? Math.round(totalNotes / userIds.length) : 0,
        mostActiveChild: totalNotes > 0 ? {
          name: mostActiveChild.name,
          noteCount: parseInt(mostActiveChild.note_count)
        } : null
      },
      timeline: timeline.map(item => ({
        date: item.date,
        count: parseInt(item.count)
      })),
      contentTypes: contentTypes.map(item => ({
        type: item.type,
        count: parseInt(item.count)
      }))
    };
  }

}
