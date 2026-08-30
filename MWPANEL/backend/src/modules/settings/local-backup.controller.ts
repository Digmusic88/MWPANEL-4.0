import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpException,
  HttpStatus,
  BadRequestException,
  NotImplementedException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../users/entities/user.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BackupRecord } from './entities/backup-record.entity';
import { BackupConfigService, BackupConfigDto } from './services/backup-config.service';
import { LocalBackupService } from './services/local-backup.service';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import * as zlib from 'zlib';
import { spawn } from 'child_process';

interface BackupInfo {
  filename: string;
  size: string;
  created: string;
  type: 'full';
  localPath: string;
}

interface BackupStatus {
  isRunning: boolean;
  lastBackup?: string;
  totalBackups: number;
  totalSize: string;
  recentBackups: BackupInfo[];
}

@ApiTags('Settings - Local Backup Only')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('settings/backup')
export class LocalBackupController implements OnModuleInit {
  private readonly logger = new Logger(LocalBackupController.name);
  private readonly backupDir = '/app/backups';
  private isBackupRunning = false;
  constructor(
    @InjectRepository(BackupRecord)
    private readonly backupRepository: Repository<BackupRecord>,
    private readonly backupConfigService: BackupConfigService,
    private readonly localBackupService: LocalBackupService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureBackupDirectory();
  }

  @Get('config')
  @ApiOperation({ summary: 'Obtener configuración de backup local' })
  @ApiResponse({ status: 200, description: 'Configuración de backup obtenida correctamente' })
  async getBackupConfig(): Promise<BackupConfigDto> {
    const config = await this.backupConfigService.getConfig();
    return {
      enableAutoBackup: config.enableAutoBackup,
      backupFrequency: config.backupFrequency,
      backupTime: config.backupTime,
      retentionCount: config.retentionCount
    };
  }

  @Put('config')
  @ApiOperation({ summary: 'Actualizar configuración de backup local' })
  @ApiResponse({ status: 200, description: 'Configuración de backup actualizada correctamente' })
  async updateBackupConfig(@Body() configDto: BackupConfigDto): Promise<{ message: string; config: BackupConfigDto }> {
    const updatedConfig = await this.backupConfigService.updateConfig(configDto);
    return {
      message: 'Configuración de backup actualizada exitosamente',
      config: {
        enableAutoBackup: updatedConfig.enableAutoBackup,
        backupFrequency: updatedConfig.backupFrequency,
        backupTime: updatedConfig.backupTime,
        retentionCount: updatedConfig.retentionCount
      }
    };
  }

  private async ensureBackupDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.backupDir, { recursive: true });
    } catch (error) {
      this.logger.error(`No se pudo preparar ${this.backupDir}`, error instanceof Error ? error.stack : String(error));
      throw error;
    }
  }

  @Get('status')
  @ApiOperation({ summary: 'Obtener estado de backups locales .tar.gz únicamente' })
  @ApiResponse({ status: 200, description: 'Estado de backups locales obtenido correctamente' })
  async getBackupStatus(): Promise<BackupStatus> {
    try {
      const files = await fs.readdir(this.backupDir);
      const backupFiles = files.filter(file => file.endsWith('.tar.gz'));
      
      const backups: BackupInfo[] = [];
      
      for (const file of backupFiles) {
        try {
          const filePath = path.join(this.backupDir, file);
          const stats = await fs.stat(filePath);
          
          backups.push({
            filename: file,
            size: this.formatBytes(stats.size),
            created: stats.birthtime.toISOString(),
            type: 'full',
            localPath: filePath
          });
        } catch (error) {
          this.logger.warn(`No se pudo inspeccionar el backup ${file}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      backups.sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());

      const totalSizeBytes = backups.reduce((total, backup) => {
        const size = this.parseSize(backup.size);
        return total + size;
      }, 0);

      return {
        isRunning: this.isBackupRunning,
        lastBackup: backups.length > 0 ? backups[0].created : undefined,
        totalBackups: backups.length,
        totalSize: this.formatBytes(totalSizeBytes),
        recentBackups: backups.slice(0, 10),
      };
    } catch (error) {
      throw new HttpException('Error al obtener estado de backups', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Post('create')
  @ApiOperation({ summary: 'Crear backup completo local .tar.gz - SOLO LOCAL, sin Google Drive' })
  @ApiResponse({ status: 200, description: 'Backup completo .tar.gz creado localmente únicamente' })
  async createLocalBackup(@Body() options: any = {}): Promise<{ message: string, filename: string, localPath: string, size: string }> {
    
    if (this.isBackupRunning) {
      throw new HttpException('Ya hay un backup en progreso', HttpStatus.CONFLICT);
    }

    try {
      this.isBackupRunning = true;
      
      // Update last backup time in configuration
      await this.backupConfigService.updateLastBackupTime();
      
      // Use the service to create the backup
      const result = await this.localBackupService.createBackup();
      
      return result;
      
    } catch (error) {
      throw new HttpException(`Error al crear backup LOCAL: ${error.message}`, HttpStatus.INTERNAL_SERVER_ERROR);
    } finally {
      this.isBackupRunning = false;
    }
  }

  @Delete(':filename')
  @ApiOperation({ summary: 'Eliminar backup local específico' })
  @ApiResponse({ status: 200, description: 'Backup local eliminado correctamente' })
  async deleteBackup(@Param('filename') filename: string): Promise<{ message: string }> {
    try {
      const filePath = this.resolveBackupPath(filename);
      
      await fs.access(filePath);
      await fs.unlink(filePath);
      await this.backupRepository.delete({ filename });
      
      return {
        message: `Backup LOCAL ${filename} eliminado exitosamente`
      };
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw new HttpException('Backup no encontrado', HttpStatus.NOT_FOUND);
      }
      throw new HttpException(`Error al eliminar backup: ${error.message}`, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Post('cleanup')
  @ApiOperation({ summary: 'Limpiar backups locales antiguos (mantener solo 10)' })
  @ApiResponse({ status: 200, description: 'Limpieza de backups locales completada' })
  async cleanupBackups(): Promise<{ message: string, deletedCount: number }> {
    const deletedCount = await this.cleanOldBackups();
    return {
      message: `Limpieza LOCAL completada. ${deletedCount} backups antiguos eliminados.`,
      deletedCount
    };
  }

  @Post('restore/:filename')
  @ApiOperation({ summary: 'Restaurar backup específico local' })
  @ApiResponse({ status: 200, description: 'Backup restaurado exitosamente' })
  async restoreBackup(@Param('filename') filename: string): Promise<{ message: string }> {
    this.resolveBackupPath(filename);
    throw new NotImplementedException(
      'La restauración directa está deshabilitada: requiere una restauración transaccional verificada y confirmación administrativa explícita.',
    );
  }

  @Post('test-restore/:filename')
  @ApiOperation({ summary: 'Validar el contenido de un backup sin restaurarlo' })
  @ApiResponse({ status: 200, description: 'Validación del backup completada' })
  async testRestoreBackup(@Param('filename') filename: string): Promise<{ message: string, testResults: any }> {
    const tempTestDir = path.join('/tmp', `backup_validation_${crypto.randomUUID()}`);
    try {
      const backupPath = this.resolveBackupPath(filename);
      await fs.access(backupPath);
      await fs.mkdir(tempTestDir, { recursive: true });
      await this.extractBackupArchive(backupPath, tempTestDir);

      const extractedEntries = await fs.readdir(tempTestDir, { withFileTypes: true });
      const extractedRoots = extractedEntries.filter((entry) => entry.isDirectory());
      if (extractedRoots.length !== 1) {
        throw new BadRequestException('El backup no contiene una única raíz válida');
      }
      const backupContentDir = path.join(tempTestDir, extractedRoots[0].name);
      const testResults = await this.performBackupTests(backupContentDir);

      return {
        message: `Validación de ${filename} completada sin modificar datos`,
        testResults
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(`Error validando backup: ${error.message}`, HttpStatus.INTERNAL_SERVER_ERROR);
    } finally {
      await fs.rm(tempTestDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private async cleanOldBackups(): Promise<number> {
    try {
      const config = await this.backupConfigService.getConfig();
      const maxBackups = config.retentionCount;
      
      const files = await fs.readdir(this.backupDir);
      const backupFiles = files.filter(file => file.endsWith('.tar.gz'));
      
      // Get file stats and sort by creation date (newest first)
      const filesWithStats = [];
      for (const file of backupFiles) {
        try {
          const filePath = path.join(this.backupDir, file);
          const stats = await fs.stat(filePath);
          filesWithStats.push({ file, filePath, birthtime: stats.birthtime });
        } catch (error) {
          this.logger.warn(`No se pudo inspeccionar ${file}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      
      // Sort by creation date (newest first)
      filesWithStats.sort((a, b) => b.birthtime.getTime() - a.birthtime.getTime());
      
      let deletedCount = 0;
      // Keep only the first maxBackups files, delete the rest
      if (filesWithStats.length > maxBackups) {
        const filesToDelete = filesWithStats.slice(maxBackups);
        
        for (const fileInfo of filesToDelete) {
          try {
            await fs.unlink(fileInfo.filePath);
            await this.backupRepository.delete({ filename: fileInfo.file });
            deletedCount++;
          } catch (error) {
            this.logger.error(`No se pudo eliminar el backup antiguo ${fileInfo.file}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      return deletedCount;
    } catch (error) {
      this.logger.error(`Falló la limpieza de backups: ${error instanceof Error ? error.message : String(error)}`);
      return 0;
    }
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  private parseSize(sizeStr: string): number {
    const match = sizeStr.match(/^(\d+(?:\.\d+)?)\s*(\w+)$/);
    if (!match) return 0;
    
    const value = parseFloat(match[1]);
    const unit = match[2].toUpperCase();
    
    const multipliers = {
      'BYTES': 1,
      'KB': 1024,
      'MB': 1024 * 1024,
      'GB': 1024 * 1024 * 1024,
      'TB': 1024 * 1024 * 1024 * 1024
    };
    
    return value * (multipliers[unit] || 1);
  }

  private resolveBackupPath(filename: string): string {
    if (!/^mw_panel_full_backup_\d{8}_\d{6}\.tar\.gz$/.test(filename)) {
      throw new BadRequestException('Nombre de backup no válido');
    }
    return path.join(this.backupDir, filename);
  }

  private async extractBackupArchive(backupPath: string, destination: string): Promise<void> {
    const entries = await this.runTar(['-tzf', backupPath], true);
    for (const entry of entries.split('\n').filter(Boolean)) {
      const normalized = path.posix.normalize(entry);
      if (path.posix.isAbsolute(entry) || normalized === '..' || normalized.startsWith('../')) {
        throw new BadRequestException('El backup contiene rutas no seguras');
      }
    }
    await this.runTar([
      '--no-same-owner',
      '--no-same-permissions',
      '-xzf', backupPath,
      '-C', destination,
    ]);
  }

  private async runTar(args: string[], captureOutput = false): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const child = spawn('tar', args, { stdio: ['ignore', captureOutput ? 'pipe' : 'ignore', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', chunk => { stdout += chunk.toString(); });
      child.stderr.on('data', chunk => { stderr += chunk.toString(); });
      child.once('error', reject);
      child.once('close', code => code === 0
        ? resolve(stdout)
        : reject(new Error(`No se pudo leer el archivo de backup${stderr ? `: ${stderr.trim()}` : ''}`)));
    });
  }

  private async performBackupTests(backupContentDir: string): Promise<any> {
    const testResults = {
      integrity: false,
      database: false,
      uploads: false,
      config: false,
      errors: []
    };

    try {
      // Test 1: Verificar integridad del backup
      const requiredFiles = ['database.sql.gz'];
      for (const file of requiredFiles) {
        try {
          await fs.access(path.join(backupContentDir, file));
          testResults.integrity = true;
        } catch (error) {
          testResults.errors.push(`Archivo requerido faltante: ${file}`);
        }
      }

      // Test 2: Validar base de datos
      try {
        const dbBackupPath = path.join(backupContentDir, 'database.sql.gz');
        const compressedData = await fs.readFile(dbBackupPath);
        const sqlContent = zlib.gunzipSync(compressedData).toString();
        
        const hasSchema = sqlContent.includes('CREATE TABLE');
        const hasData = sqlContent.includes('COPY ') || sqlContent.includes('INSERT INTO');
        if (hasSchema && hasData) {
          testResults.database = true;
        } else {
          testResults.errors.push('El backup de base de datos no contiene datos válidos');
        }
      } catch (error) {
        testResults.errors.push(`Error validando base de datos: ${error.message}`);
      }

      // Test 3: Verificar uploads
      try {
        const uploadsPath = path.join(backupContentDir, 'uploads');
        await fs.access(uploadsPath);
        testResults.uploads = true;
      } catch (error) {
        testResults.errors.push('Directorio de uploads no encontrado (puede ser normal)');
      }

      // Test 4: Verificar archivos de configuración
      try {
        const configPath = path.join(backupContentDir, 'config');
        await fs.access(configPath);
        testResults.config = true;
      } catch (error) {
        testResults.errors.push('Directorio de configuración no encontrado');
      }

    } catch (error) {
      testResults.errors.push(`Error general en tests: ${error.message}`);
    }

    return testResults;
  }
}
