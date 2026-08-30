import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { BackupRecord, BackupType, BackupStatus } from '../entities/backup-record.entity';
import { exec, execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { createWriteStream } from 'fs';
import { createGzip } from 'zlib';
import { spawn } from 'child_process';
import { pipeline } from 'stream/promises';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

interface TimeMachineConfig {
  hourly: { retain: number; path: string };
  daily: { retain: number; path: string };
  weekly: { retain: number; path: string };
  monthly: { retain: number; path: string };
}

// Define qué incluye cada tipo de backup
type BackupContent = 'database' | 'uploads' | 'config' | 'source';

interface BackupTypeContent {
  hourly: BackupContent[];
  daily: BackupContent[];
  weekly: BackupContent[];
  monthly: BackupContent[];
}

@Injectable()
export class TimeMachineBackupService {
  private readonly logger = new Logger(TimeMachineBackupService.name);

  // =============================================================================
  // ESTRATEGIA OPTIMIZADA DE BACKUPS (Actualizada Enero 2026)
  // =============================================================================
  // Hourly (24 últimos):  Solo DB (~5MB)          → Recuperación granular de datos
  // Daily (4 últimos):    Solo DB (~5MB)          → Protección de datos diaria (ligero)
  // Weekly (4 últimos):   DB + Uploads + Config   → Snapshot semanal completo
  // Monthly (3 últimos):  TODO completo (~5GB)    → Recuperación ante desastres
  // =============================================================================
  // NOTA: Los uploads se guardan SOLO en weekly/monthly para ahorrar espacio

  private readonly config: TimeMachineConfig = {
    hourly: { retain: 24, path: '/app/time-machine-backups/hourly' },
    daily: { retain: 4, path: '/app/time-machine-backups/daily' },   // Reducido de 7 a 4
    weekly: { retain: 4, path: '/app/time-machine-backups/weekly' },
    monthly: { retain: 3, path: '/app/time-machine-backups/monthly' },
  };

  // Contenido de cada tipo de backup
  private readonly backupContents: BackupTypeContent = {
    hourly: ['database'],                                    // Solo DB (~5MB comprimido)
    daily: ['database'],                                     // Solo DB (~5MB) - SIN uploads
    weekly: ['database', 'uploads', 'config'],               // DB + Uploads + Config (completo)
    monthly: ['database', 'uploads', 'config', 'source'],    // Todo completo
  };

  constructor(
    @InjectRepository(BackupRecord)
    private readonly backupRecordRepository: Repository<BackupRecord>,
    private readonly dataSource: DataSource,
  ) {
    this.initializeDirectories();
  }

  private async initializeDirectories(): Promise<void> {
    for (const [type, config] of Object.entries(this.config)) {
      try {
        await fs.promises.mkdir(config.path, { recursive: true });
        this.logger.log(`📁 Time Machine directory initialized: ${type}`);
      } catch (error) {
        this.logger.warn(`Warning creating directory ${config.path}: ${error.message}`);
      }
    }
  }

  // =============================================================================
  // MÉTODOS PÚBLICOS DE BACKUP
  // =============================================================================

  async createHourlyBackup(): Promise<{ filename: string; size: string; path: string }> {
    // PRIMERO limpiar backups antiguos para asegurar espacio
    await this.cleanOldBackups('hourly');
    return this.createBackup('hourly');
  }

  async createDailyBackup(): Promise<{ filename: string; size: string; path: string }> {
    await this.cleanOldBackups('daily');
    return this.createBackup('daily');
  }

  async createWeeklyBackup(): Promise<{ filename: string; size: string; path: string }> {
    await this.cleanOldBackups('weekly');
    return this.createBackup('weekly');
  }

  async createMonthlyBackup(): Promise<{ filename: string; size: string; path: string }> {
    await this.cleanOldBackups('monthly');
    return this.createBackup('monthly');
  }

  // =============================================================================
  // LÓGICA PRINCIPAL DE BACKUP
  // =============================================================================

  private async createBackup(
    type: 'hourly' | 'daily' | 'weekly' | 'monthly',
  ): Promise<{ filename: string; size: string; path: string }> {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '').replace('T', '_');
    const backupDir = path.join(this.config[type].path, timestamp);
    const contents = this.backupContents[type];

    this.logger.log(`🚀 Creating ${type.toUpperCase()} backup: ${timestamp}`);
    this.logger.log(`   Contents: ${contents.join(', ')}`);

    try {
      // Crear directorio del backup
      await fs.promises.mkdir(backupDir, { recursive: true });

      const metadata: Record<string, any> = {
        timestamp: new Date().toISOString(),
        type,
        contents,
        files: {},
      };

      // 1. SIEMPRE incluir base de datos (comprimida)
      if (contents.includes('database')) {
        const dbPath = path.join(backupDir, 'database.sql.gz');
        await this.createDatabaseBackupCompressed(dbPath);
        metadata.files.database = await this.getFileSize(dbPath);
        this.logger.log(`   ✅ Database: ${metadata.files.database}`);
      }

      // 2. Uploads (solo para daily, weekly, monthly)
      if (contents.includes('uploads')) {
        const uploadsPath = path.join(backupDir, 'uploads.tar.gz');
        await this.createUploadsBackup(uploadsPath);
        metadata.files.uploads = await this.getFileSize(uploadsPath);
        this.logger.log(`   ✅ Uploads: ${metadata.files.uploads}`);
      }

      // 3. Configuración (solo para weekly, monthly)
      if (contents.includes('config')) {
        const configPath = path.join(backupDir, 'config.tar.gz');
        await this.createConfigBackup(configPath);
        metadata.files.config = await this.getFileSize(configPath);
        this.logger.log(`   ✅ Config: ${metadata.files.config}`);
      }

      // 4. Código fuente (solo para monthly)
      if (contents.includes('source')) {
        const sourcePath = path.join(backupDir, 'source.tar.gz');
        await this.createSourceBackup(sourcePath);
        metadata.files.source = await this.getFileSize(sourcePath);
        this.logger.log(`   ✅ Source: ${metadata.files.source}`);
      }

      // Guardar metadata
      metadata.totalSize = await this.calculateDirectorySize(backupDir);
      await fs.promises.writeFile(
        path.join(backupDir, 'metadata.json'),
        JSON.stringify(metadata, null, 2),
      );

      // Registrar en base de datos
      await this.recordBackup(type, timestamp, metadata.totalSize, backupDir);

      this.logger.log(`✅ ${type.toUpperCase()} backup completed: ${timestamp} (${metadata.totalSize})`);

      return {
        filename: timestamp,
        size: metadata.totalSize,
        path: backupDir,
      };
    } catch (error) {
      this.logger.error(`❌ Error creating ${type} backup: ${error.message}`);

      // Limpiar backup parcial
      try {
        await fs.promises.rm(backupDir, { recursive: true, force: true });
      } catch (cleanupError) {
        this.logger.warn(`Warning cleaning up failed backup: ${cleanupError.message}`);
      }

      throw error;
    }
  }

  // =============================================================================
  // MÉTODOS DE BACKUP INDIVIDUALES
  // =============================================================================

  /**
   * Backup de base de datos usando TypeORM DataSource (método más confiable)
   * Comprime directamente a .gz para ahorrar espacio
   */
  private async createDatabaseBackupCompressed(outputPath: string): Promise<void> {
    try {
      // Obtener credenciales de la conexión activa
      const dbHost = process.env.DB_HOST;
      const dbPort = process.env.DB_PORT || '5432';
      const dbUser = process.env.DB_USER;
      const dbPassword = process.env.DB_PASSWORD;
      const dbName = process.env.DB_NAME;
      if (!dbHost || !dbUser || !dbPassword || !dbName) {
        throw new Error('Configuración de base de datos incompleta');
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
        pipeline(child.stdout, createGzip(), createWriteStream(outputPath)),
        exitPromise,
      ]);

      // Verificar que el backup tiene contenido
      const stats = await fs.promises.stat(outputPath);
      if (stats.size < 1000) {
        // Menos de 1KB es sospechoso
        throw new Error(`Database backup too small: ${stats.size} bytes`);
      }

      this.logger.log(`   📊 Database backup size: ${this.formatBytes(stats.size)}`);
    } catch (error) {
      this.logger.error(`pg_dump failed: ${error.message}`);
      throw new Error('No se pudo crear una copia restaurable de la base de datos');
    }
  }

  /**
   * Backup de uploads (archivos subidos por usuarios)
   */
  private async createUploadsBackup(outputPath: string): Promise<void> {
    const uploadsPath = '/app/uploads';

    await fs.promises.access(uploadsPath);
    await execFileAsync('tar', ['-czf', outputPath, '-C', '/app', 'uploads/'], {
      timeout: 300000,
    });
    await this.assertNonEmptyFile(outputPath, 'Uploads backup archive');
  }

  /**
   * Backup de configuración (archivos .env, docker-compose, etc.)
   */
  private async createConfigBackup(outputPath: string): Promise<void> {
    const configDir = await fs.promises.mkdtemp('/tmp/mw-config-backup-');

    try {
      await fs.promises.mkdir(configDir, { recursive: true });

      // Copiar archivos de configuración importantes
      const configFiles = [
        { src: '/app/package.json', dest: `${configDir}/package.json` },
        { src: '/app/nest-cli.json', dest: `${configDir}/nest-cli.json` },
        { src: '/app/tsconfig.json', dest: `${configDir}/tsconfig.json` },
      ];

      for (const file of configFiles) {
        try {
          await fs.promises.copyFile(file.src, file.dest);
        } catch {
          // Archivo no existe, continuar
        }
      }

      const copiedFiles = await fs.promises.readdir(configDir);
      if (copiedFiles.length === 0) {
        throw new Error('No configuration files are available in the runtime image');
      }

      await execFileAsync('tar', ['-czf', outputPath, '-C', configDir, '.']);
      await this.assertNonEmptyFile(outputPath, 'Configuration backup archive');
    } finally {
      // Limpiar directorio temporal
      try {
        await fs.promises.rm(configDir, { recursive: true, force: true });
      } catch {
        // Ignorar errores de limpieza
      }
    }
  }

  /**
   * Backup del código fuente compilado (dist)
   */
  private async createSourceBackup(outputPath: string): Promise<void> {
    await fs.promises.access('/app/dist');
    await execFileAsync(
      'tar',
      [
        '-czf', outputPath,
        '-C', '/app',
        '--exclude=node_modules',
        '--exclude=time-machine-backups',
        '--exclude=*.log',
        '--exclude=uploads',
        'dist/',
      ],
      { timeout: 300000 },
    );
    await this.assertNonEmptyFile(outputPath, 'Source backup archive');
  }

  private async assertNonEmptyFile(filePath: string, label: string): Promise<void> {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile() || stat.size === 0) {
      throw new Error(`${label} is empty`);
    }
  }

  // =============================================================================
  // LIMPIEZA DE BACKUPS ANTIGUOS
  // =============================================================================

  /**
   * Limpia backups antiguos ANTES de crear uno nuevo
   * Esto asegura que siempre haya espacio disponible
   */
  private async cleanOldBackups(type: 'hourly' | 'daily' | 'weekly' | 'monthly'): Promise<void> {
    const backupPath = this.config[type].path;
    const retainCount = this.config[type].retain;

    try {
      let entries: string[];
      try {
        entries = await fs.promises.readdir(backupPath);
      } catch {
        // Directorio no existe, nada que limpiar
        return;
      }

      // Filtrar solo directorios (los backups son directorios)
      const backupDirs: string[] = [];
      for (const entry of entries) {
        const entryPath = path.join(backupPath, entry);
        try {
          const stat = await fs.promises.stat(entryPath);
          if (stat.isDirectory()) {
            backupDirs.push(entry);
          }
        } catch {
          // Ignorar errores de stat
        }
      }

      // Si hay menos backups que el límite, no hacer nada
      // Usamos retainCount - 1 porque vamos a crear uno nuevo
      if (backupDirs.length < retainCount) {
        this.logger.log(`🧹 ${type}: ${backupDirs.length}/${retainCount} backups, no cleanup needed`);
        return;
      }

      // Ordenar por timestamp (formato: YYYYMMDD_HHMMSS)
      backupDirs.sort();

      // Calcular cuántos eliminar (mantener retainCount - 1 para dejar espacio al nuevo)
      const toDeleteCount = backupDirs.length - (retainCount - 1);
      if (toDeleteCount <= 0) {
        return;
      }

      const toDelete = backupDirs.slice(0, toDeleteCount);

      this.logger.log(`🧹 ${type}: Cleaning ${toDelete.length} old backups (keeping ${retainCount - 1} + 1 new)`);

      for (const entry of toDelete) {
        const entryPath = path.join(backupPath, entry);
        try {
          await fs.promises.rm(entryPath, { recursive: true, force: true });
          this.logger.log(`   🗑️ Deleted: ${entry}`);

          // También eliminar de la base de datos
          await this.deleteBackupRecord(type, entry);
        } catch (deleteError) {
          this.logger.warn(`   ⚠️ Failed to delete ${entry}: ${deleteError.message}`);
        }
      }

      this.logger.log(`✅ ${type}: Cleanup completed`);
    } catch (error) {
      this.logger.error(`❌ Error cleaning ${type} backups: ${error.message}`);
    }
  }

  /**
   * Elimina el registro de backup de la base de datos
   */
  private async deleteBackupRecord(type: string, filename: string): Promise<void> {
    try {
      const backupTypeMap: Record<string, BackupType> = {
        hourly: BackupType.TIME_MACHINE_HOURLY,
        daily: BackupType.TIME_MACHINE_DAILY,
        weekly: BackupType.TIME_MACHINE_WEEKLY,
        monthly: BackupType.TIME_MACHINE_MONTHLY,
      };

      await this.backupRecordRepository.delete({
        filename,
        type: backupTypeMap[type],
      });
    } catch (error) {
      // Ignorar errores de eliminación de registros
    }
  }

  // =============================================================================
  // REGISTRO DE BACKUPS
  // =============================================================================

  private async recordBackup(type: string, timestamp: string, size: string, backupPath: string): Promise<void> {
    try {
      const backupTypeMap: Record<string, BackupType> = {
        hourly: BackupType.TIME_MACHINE_HOURLY,
        daily: BackupType.TIME_MACHINE_DAILY,
        weekly: BackupType.TIME_MACHINE_WEEKLY,
        monthly: BackupType.TIME_MACHINE_MONTHLY,
      };

      const backupRecord = this.backupRecordRepository.create({
        filename: timestamp,
        type: backupTypeMap[type],
        status: BackupStatus.COMPLETED,
        localPath: backupPath,
        backupStartTime: new Date(),
        backupEndTime: new Date(),
        metadata: {
          type,
          timeMachine: true,
          retain: this.config[type].retain,
          contents: this.backupContents[type],
          timestamp: new Date().toISOString(),
          size,
        },
      });

      await this.backupRecordRepository.save(backupRecord);
    } catch (error) {
      this.logger.warn(`Warning recording backup: ${error.message}`);
    }
  }

  // =============================================================================
  // UTILIDADES
  // =============================================================================

  private async getFileSize(filePath: string): Promise<string> {
    try {
      const stats = await fs.promises.stat(filePath);
      return this.formatBytes(stats.size);
    } catch {
      return '0 B';
    }
  }

  private async calculateDirectorySize(dirPath: string): Promise<string> {
    try {
      const { stdout } = await execAsync(`du -sh "${dirPath}" | cut -f1`);
      return stdout.trim();
    } catch {
      return 'Unknown';
    }
  }

  private formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  // =============================================================================
  // MÉTODOS DE ESTADO Y CONSULTA
  // =============================================================================

  async getBackupStatus(): Promise<{
    containerStatus: string;
    databaseStatus: string;
    diskSpace: { available: string; used: string };
    cronJobs: { enabled: boolean; count: number };
    backupStats: {
      hourly: { count: number; retention: number; size: number };
      daily: { count: number; retention: number; size: number };
      weekly: { count: number; retention: number; size: number };
      monthly: { count: number; retention: number; size: number };
      total: { count: number; size: number };
    };
    latestBackup: { type: string; timestamp: string; age: string; path: string } | null;
    timestamp: string;
  }> {
    const stats = {
      hourly: { count: 0, retention: this.config.hourly.retain, size: 0 },
      daily: { count: 0, retention: this.config.daily.retain, size: 0 },
      weekly: { count: 0, retention: this.config.weekly.retain, size: 0 },
      monthly: { count: 0, retention: this.config.monthly.retain, size: 0 },
      total: { count: 0, size: 0 },
    };

    let latestBackup = null;
    let latestTime = 0;

    for (const [type, config] of Object.entries(this.config)) {
      try {
        const rawEntries = await fs.promises.readdir(config.path, { withFileTypes: true });
        const entries = rawEntries
          .filter(entry => entry.isDirectory() && /^\d{8}_\d{6}$/.test(entry.name))
          .map(entry => entry.name);
        stats[type].count = entries.length;

        const { stdout } = await execAsync(`du -sm "${config.path}" 2>/dev/null | cut -f1`);
        stats[type].size = parseInt(stdout.trim()) || 0;

        stats.total.count += entries.length;
        stats.total.size += stats[type].size;

        // Encontrar el backup más reciente
        for (const entry of entries) {
          const entryPath = path.join(config.path, entry);
          try {
            const stat = await fs.promises.stat(entryPath);
            if (stat.mtime.getTime() > latestTime) {
              latestTime = stat.mtime.getTime();
              latestBackup = {
                type,
                timestamp: entry,
                age: this.calculateAge(stat.mtime),
                path: entryPath,
              };
            }
          } catch {
            // Ignorar
          }
        }
      } catch {
        // Directorio no existe
      }
    }

    // Obtener espacio en disco
    let diskSpace = { available: 'N/A', used: 'N/A' };
    try {
      const { stdout } = await execAsync('df -h /app/time-machine-backups | tail -1');
      const parts = stdout.trim().split(/\s+/);
      diskSpace = { available: parts[3] || 'N/A', used: parts[4] || 'N/A' };
    } catch {
      // Ignorar
    }

    let databaseStatus = 'unavailable';
    try {
      await this.dataSource.query('SELECT 1');
      databaseStatus = 'available';
    } catch {
      // El estado debe reflejar la conexión real, no asumir disponibilidad.
    }

    return {
      containerStatus: 'running',
      databaseStatus,
      diskSpace,
      cronJobs: { enabled: true, count: 4 },
      backupStats: stats,
      latestBackup,
      timestamp: new Date().toISOString(),
    };
  }

  async getBackupStatusLegacy(): Promise<{
    hourly: { count: number; latest: string; size: string };
    daily: { count: number; latest: string; size: string };
    weekly: { count: number; latest: string; size: string };
    monthly: { count: number; latest: string; size: string };
    totalSize: string;
  }> {
    const status = {
      hourly: { count: 0, latest: 'None', size: '0 B' },
      daily: { count: 0, latest: 'None', size: '0 B' },
      weekly: { count: 0, latest: 'None', size: '0 B' },
      monthly: { count: 0, latest: 'None', size: '0 B' },
      totalSize: '0 B',
    };

    let totalSizeBytes = 0;

    for (const [type, config] of Object.entries(this.config)) {
      try {
        const entries = await fs.promises.readdir(config.path);
        status[type].count = entries.length;

        if (entries.length > 0) {
          entries.sort().reverse();
          status[type].latest = entries[0];

          const { stdout } = await execAsync(`du -sb "${config.path}" | cut -f1`);
          const sizeBytes = parseInt(stdout.trim(), 10) || 0;
          totalSizeBytes += sizeBytes;
          status[type].size = this.formatBytes(sizeBytes);
        }
      } catch {
        // Ignorar
      }
    }

    status.totalSize = this.formatBytes(totalSizeBytes);
    return status;
  }

  private calculateAge(date: Date): string {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));

    if (diffMins < 1) return 'hace menos de un minuto';
    if (diffMins < 60) return `hace ${diffMins} min`;

    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `hace ${diffHours} h`;

    const diffDays = Math.floor(diffHours / 24);
    return `hace ${diffDays} d`;
  }

  async listBackups(type?: 'hourly' | 'daily' | 'weekly' | 'monthly'): Promise<
    Array<{
      type: string;
      timestamp: string;
      size: string;
      path: string;
      contents: string[];
      date: string;
      age: string;
    }>
  > {
    const backups = [];
    const typesToList = type ? [type] : (['hourly', 'daily', 'weekly', 'monthly'] as const);

    for (const backupType of typesToList) {
      const config = this.config[backupType];

      try {
        const entries = await fs.promises.readdir(config.path);

        for (const entry of entries.sort().reverse()) {
          const backupPath = path.join(config.path, entry);
          const stat = await fs.promises.stat(backupPath);
          if (!stat.isDirectory() || !/^\d{8}_\d{6}$/.test(entry)) continue;
          const size = await this.calculateDirectorySize(backupPath);

          backups.push({
            type: backupType,
            timestamp: entry,
            size,
            path: backupPath,
            contents: this.backupContents[backupType],
            date: stat.mtime.toISOString(),
            age: this.calculateAge(stat.mtime),
          });
        }
      } catch {
        // Ignorar errores
      }
    }

    return backups;
  }

  async deleteBackup(type: 'hourly' | 'daily' | 'weekly' | 'monthly', timestamp: string): Promise<void> {
    if (!Object.prototype.hasOwnProperty.call(this.config, type)) {
      throw new Error('Tipo de backup no válido');
    }
    if (!/^\d{8}_\d{6}$/.test(timestamp)) {
      throw new Error('Identificador de backup no válido');
    }
    const backupPath = path.join(this.config[type].path, timestamp);

    try {
      await fs.promises.rm(backupPath, { recursive: true, force: true });
      this.logger.log(`🗑️ Deleted ${type} backup: ${timestamp}`);
      await this.deleteBackupRecord(type, timestamp);
    } catch (error) {
      this.logger.error(`❌ Error deleting ${type} backup ${timestamp}: ${error.message}`);
      throw error;
    }
  }

  async verifyBackup(
    type: 'hourly' | 'daily' | 'weekly' | 'monthly',
    timestamp: string,
  ): Promise<{ valid: true; type: string; timestamp: string; checkedFiles: string[] }> {
    if (!Object.prototype.hasOwnProperty.call(this.config, type) || !/^\d{8}_\d{6}$/.test(timestamp)) {
      throw new Error('Identificador de backup no válido');
    }

    const backupPath = path.join(this.config[type].path, timestamp);
    const stat = await fs.promises.stat(backupPath).catch(() => null);
    if (!stat?.isDirectory()) throw new NotFoundException('La copia de seguridad no existe');

    let metadata: any;
    try {
      metadata = JSON.parse(await fs.promises.readFile(path.join(backupPath, 'metadata.json'), 'utf8'));
    } catch {
      throw new Error('La metadata de la copia no existe o no es válida');
    }
    if (metadata.type !== type || !Array.isArray(metadata.contents)) {
      throw new Error('La metadata no corresponde con la copia solicitada');
    }

    const checkedFiles = ['metadata.json'];
    for (const content of this.backupContents[type]) {
      const filename = content === 'database' ? 'database.sql.gz' : `${content}.tar.gz`;
      const filePath = path.join(backupPath, filename);
      const fileStat = await fs.promises.stat(filePath).catch(() => null);
      if (!fileStat?.isFile() || fileStat.size === 0) throw new Error(`Falta el archivo requerido ${filename}`);
      await this.runIntegrityCheck(content === 'database' ? 'gzip' : 'tar', filePath);
      checkedFiles.push(filename);
    }

    return { valid: true, type, timestamp, checkedFiles };
  }

  private async runIntegrityCheck(kind: 'gzip' | 'tar', filePath: string): Promise<void> {
    const command = kind === 'gzip' ? 'gzip' : 'tar';
    const args = kind === 'gzip' ? ['-t', filePath] : ['-tzf', filePath];
    await new Promise<void>((resolve, reject) => {
      const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.on('data', chunk => { stderr += chunk.toString(); });
      child.once('error', reject);
      child.once('close', code => code === 0
        ? resolve()
        : reject(new Error(`Archivo corrupto: ${path.basename(filePath)}${stderr ? ` (${stderr.trim()})` : ''}`)));
    });
  }
}
