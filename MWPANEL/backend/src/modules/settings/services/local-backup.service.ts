import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BackupRecord, BackupType, BackupStatus } from '../entities/backup-record.entity';
import { BackupConfigService } from './backup-config.service';
import * as fs from 'fs/promises';
import * as path from 'path';
import { createHash } from 'crypto';
import { spawn } from 'child_process';
import { createWriteStream } from 'fs';
import { createReadStream } from 'fs';
import { createGzip } from 'zlib';
import { pipeline } from 'stream/promises';

@Injectable()
export class LocalBackupService implements OnModuleInit {
  private readonly logger = new Logger(LocalBackupService.name);
  private readonly backupDir = '/app/backups';

  constructor(
    @InjectRepository(BackupRecord)
    private readonly backupRepository: Repository<BackupRecord>,
    private readonly backupConfigService: BackupConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureBackupDirectory();
  }

  private async ensureBackupDirectory(): Promise<void> {
    try {
      await fs.mkdir(this.backupDir, { recursive: true });
      this.logger.log(`✅ Local backup directory ensured: ${this.backupDir}`);
    } catch (error) {
      this.logger.error('❌ Failed to create backup directory:', error);
      throw error;
    }
  }

  async createBackup(): Promise<{ message: string; filename: string; localPath: string; size: string }> {
    this.logger.log('🎯 LOCAL BACKUP CREATE CALLED - CREATING .tar.gz LOCALLY ONLY');
    const startedAt = new Date();
    const timestamp = startedAt.toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '_');
    const backupDirName = `mw_panel_full_backup_${timestamp}`;
    const tempBackupDir = path.join('/tmp', backupDirName);
    const finalArchiveName = `${backupDirName}.tar.gz`;
    const finalArchivePath = path.join(this.backupDir, finalArchiveName);

    try {
      this.logger.log('🚀 Iniciando backup completo LOCAL...', { tempBackupDir });
      await fs.mkdir(tempBackupDir, { recursive: true });

      this.logger.log('📊 Creando backup de base de datos...');
      await this.createDatabaseBackupInDir(tempBackupDir);

      this.logger.log('📁 Copiando archivos de uploads...');
      await this.copyUploadsToBackup(tempBackupDir);

      this.logger.log('⚙️ Copiando archivos de configuración...');
      await this.copyConfigToBackup(tempBackupDir);

      this.logger.log('🗜️ Comprimiendo backup completo LOCAL...');
      await this.runTar(['-czf', finalArchivePath, '-C', '/tmp', backupDirName]);

      const stats = await fs.stat(finalArchivePath);
      if (stats.size < 1000) {
        throw new Error(`El archivo final es sospechosamente pequeño: ${stats.size} bytes`);
      }
      this.logger.log(`✅ Archivo LOCAL .tar.gz creado: ${this.formatBytes(stats.size)}`);

      // Save backup record to database
      const backupRecord = this.backupRepository.create({
        filename: finalArchiveName,
        type: BackupType.LOCAL,
        status: BackupStatus.COMPLETED,
        fileSize: stats.size,
        localPath: finalArchivePath,
        driveFileId: null,
        driveFileName: null,
        backupStartTime: startedAt,
        backupEndTime: new Date(),
        checksum: await this.calculateChecksum(finalArchivePath),
      });
      
      await this.backupRepository.save(backupRecord);
      this.logger.log('💾 Registro de backup LOCAL guardado en base de datos');

      // Solo se eliminan copias antiguas después de confirmar la nueva.
      await this.cleanOldBackups();

      return {
        message: 'Backup completo .tar.gz creado exitosamente LOCAL (sin Google Drive)',
        filename: finalArchiveName,
        localPath: finalArchivePath,
        size: this.formatBytes(stats.size)
      };
      
    } catch (error) {
      this.logger.error('Error creating LOCAL backup:', error);
      await fs.rm(finalArchivePath, { force: true }).catch((cleanupError) =>
        this.logger.warn(`No se pudo retirar el archivo parcial ${finalArchiveName}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`),
      );
      throw error;
    } finally {
      await fs.rm(tempBackupDir, { recursive: true, force: true }).catch((cleanupError) =>
        this.logger.warn(`No se pudo limpiar ${tempBackupDir}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`),
      );
    }
  }

  private async cleanOldBackups(): Promise<number> {
    try {
      const config = await this.backupConfigService.getConfig();
      const maxBackups = config.retentionCount;
      
      const files = await fs.readdir(this.backupDir);
      const backupFiles = files.filter(file => file.endsWith('.tar.gz'));
      
      const filesWithStats = [];
      for (const file of backupFiles) {
        try {
          const filePath = path.join(this.backupDir, file);
          const stats = await fs.stat(filePath);
          filesWithStats.push({ file, filePath, birthtime: stats.birthtime });
        } catch (error) {
          this.logger.warn(`Error getting stats for ${file}:`, error.message);
        }
      }
      
      filesWithStats.sort((a, b) => b.birthtime.getTime() - a.birthtime.getTime());
      
      let deletedCount = 0;
      if (filesWithStats.length > maxBackups) {
        const filesToDelete = filesWithStats.slice(maxBackups);
        
        for (const fileInfo of filesToDelete) {
          try {
            await fs.unlink(fileInfo.filePath);
            await this.backupRepository.delete({ filename: fileInfo.file });
            this.logger.log(`🗑️ Backup LOCAL eliminado (mantener solo ${maxBackups}): ${fileInfo.file}`);
            deletedCount++;
          } catch (error) {
            this.logger.warn(`Error eliminando archivo ${fileInfo.file}:`, error.message);
          }
        }
      }
      
      this.logger.log(`🧹 Limpieza LOCAL completada: ${deletedCount} backups eliminados, ${Math.min(filesWithStats.length, maxBackups)} mantenidos`);
      return deletedCount;
    } catch (error) {
      this.logger.error('Error durante limpieza de backups LOCAL:', error);
      return 0;
    }
  }

  private async createDatabaseBackupInDir(backupDir: string): Promise<void> {
    const dbBackupPath = path.join(backupDir, 'database.sql.gz');
    const dbHost = process.env.DB_HOST;
    const dbPort = process.env.DB_PORT || '5432';
    const dbUser = process.env.DB_USER;
    const dbPassword = process.env.DB_PASSWORD;
    const dbName = process.env.DB_NAME;

    if (!dbHost || !dbUser || !dbPassword || !dbName) {
      throw new Error('Configuración de base de datos incompleta para crear el backup');
    }

    const child = spawn('pg_dump', [
      '-h', dbHost,
      '-p', dbPort,
      '-U', dbUser,
      '-d', dbName,
      '--no-owner',
      '--no-privileges',
    ], {
      env: { ...process.env, PGPASSWORD: dbPassword },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    const exitPromise = new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code) => code === 0
        ? resolve()
        : reject(new Error(`pg_dump terminó con código ${code}: ${stderr.trim()}`)));
    });

    await Promise.all([
      pipeline(child.stdout, createGzip(), createWriteStream(dbBackupPath)),
      exitPromise,
    ]);

    const stats = await fs.stat(dbBackupPath);
    if (stats.size < 1000) {
      throw new Error(`El volcado de base de datos es sospechosamente pequeño: ${stats.size} bytes`);
    }
    this.logger.log(`Database dump created successfully: ${this.formatBytes(stats.size)}`);
  }

  private async copyUploadsToBackup(backupDir: string): Promise<void> {
    const uploadsSource = '/app/uploads';
    const uploadsDestination = `${backupDir}/uploads`;
    
    try {
      await fs.access(uploadsSource);
      await fs.mkdir(uploadsDestination, { recursive: true });
      await fs.cp(uploadsSource, uploadsDestination, { recursive: true, force: true });
      this.logger.log('Uploads copied successfully for LOCAL backup');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.logger.log('No existe directorio de adjuntos; se incluirá uno vacío');
        await fs.mkdir(uploadsDestination, { recursive: true });
        return;
      }
      throw new Error(`No se pudieron copiar los adjuntos: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async copyConfigToBackup(backupDir: string): Promise<void> {
    const configDestination = `${backupDir}/config`;
    await fs.mkdir(configDestination, { recursive: true });
    
    // Never copy secrets into an unencrypted archive. Runtime credentials and
    // environment values must be restored from the deployment secret store.
    const configFiles = ['/app/package.json', '/app/nest-cli.json', '/app/tsconfig.json'];
    
    for (const configFile of configFiles) {
      try {
        await fs.access(configFile);
        const filename = path.basename(configFile);
        await fs.copyFile(configFile, `${configDestination}/${filename}`);
        this.logger.log(`Config file copied for LOCAL backup: ${filename}`);
      } catch (error) {
        this.logger.warn(`Config file not found: ${configFile}`);
      }
    }
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  private async calculateChecksum(filePath: string): Promise<string> {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    await new Promise<void>((resolve, reject) => {
      stream.on('data', chunk => hash.update(chunk));
      stream.once('error', reject);
      stream.once('end', resolve);
    });
    return hash.digest('hex');
  }

  private async runTar(args: string[]): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('tar', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
      child.once('error', reject);
      child.once('close', (code) => code === 0
        ? resolve()
        : reject(new Error(`tar terminó con código ${code}${stderr ? `: ${stderr.trim()}` : ''}`)));
    });
  }
}
