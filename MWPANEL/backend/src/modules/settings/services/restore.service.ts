import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BackupRecord, BackupType, BackupStatus as BackupRecordStatus } from '../entities/backup-record.entity';
import { GoogleDriveService } from '../../educational-resources/services/google-drive.service';
import { RestoreProgressGateway, RestoreProgressEvent } from '../gateways/restore-progress.gateway';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { SettingsService } from '../settings.service';

const execAsync = promisify(exec);

export interface RestoreOptions {
  backupId?: string;
  driveFileId?: string;
  localFilePath?: string;
  createPreRestoreBackup?: boolean;
  skipDataValidation?: boolean;
  restoreToDatabase?: string;
  confirmationToken?: string;
  sessionId: string;
  userId: string;
}

export interface RestoreResult {
  success: boolean;
  sessionId: string;
  message: string;
  backupCreated?: string;
  restoredFrom: string;
  duration: number;
  error?: string;
  logs?: string[];
}

export interface RestoreStep {
  name: string;
  description: string;
  weight: number; // Percentage of total progress
}

@Injectable()
export class RestoreService {
  private readonly logger = new Logger(RestoreService.name);
  private readonly backupDir = '/opt/mw-panel/backups';
  private readonly tempDir = '/tmp/mw-panel-restore';
  private readonly restoreTokens = new Map<string, { userId: string; expiresAt: number }>();
  private readonly restoreSessions = new Map<string, {
    status: 'starting' | 'active' | 'completed' | 'failed';
    progress: number;
    step: string;
    message: string;
    startedAt: Date;
    finishedAt?: Date;
  }>();
  
  private readonly restoreSteps: RestoreStep[] = [
    { name: 'validation', description: 'Validando archivo de backup', weight: 10 },
    { name: 'pre_backup', description: 'Creando backup de seguridad', weight: 20 },
    { name: 'preparation', description: 'Activando modo mantenimiento', weight: 10 },
    { name: 'restore_database', description: 'Restaurando base de datos', weight: 50 },
    { name: 'verification', description: 'Verificando integridad de datos', weight: 10 }
  ];

  constructor(
    @InjectRepository(BackupRecord)
    private readonly backupRepository: Repository<BackupRecord>,
    private readonly googleDriveService: GoogleDriveService,
    private readonly progressGateway: RestoreProgressGateway,
    private readonly settingsService: SettingsService,
  ) {
    this.initializeTempDir();
  }

  private async initializeTempDir() {
    try {
      await fs.mkdir(this.tempDir, { recursive: true });
    } catch (error) {
      this.logger.error('Failed to create temp directory:', error);
    }
  }

  async executeRestore(options: RestoreOptions): Promise<RestoreResult> {
    const startTime = Date.now();
    const { sessionId } = options;
    let logs: string[] = [];
    let currentProgress = 0;

    try {
      this.logger.log(`Starting restore process for session ${sessionId}`);
      this.restoreSessions.set(sessionId, {
        status: 'starting', progress: 0, step: 'starting',
        message: 'Iniciando restauración', startedAt: new Date(),
      });
      
      // Emit initial status
      this.progressGateway.emitStatus(sessionId, {
        sessionId,
        status: 'starting',
        data: { options }
      });

      // Step 1: Validation (10%)
      let stepResult = await this.executeStep(
        sessionId, 
        'validation', 
        currentProgress, 
        async () => {
          const backupFile = await this.validateAndPrepareBackup(options);
          logs.push(`Backup file validated: ${backupFile}`);
          return backupFile;
        }
      );
      currentProgress = stepResult.progress;
      const backupFile = stepResult.result as string;

      // Step 2: Pre-backup creation (20%)
      let preBackupFile: string | undefined;
      if (options.createPreRestoreBackup !== false) {
        stepResult = await this.executeStep(
          sessionId,
          'pre_backup',
          currentProgress,
          async () => {
            preBackupFile = await this.createPreRestoreBackup(sessionId);
            logs.push(`Pre-restore backup created: ${preBackupFile}`);
            return preBackupFile;
          }
        );
        currentProgress = stepResult.progress;
      }

      // Step 3: Preparation (5%)
      stepResult = await this.executeStep(
        sessionId,
        'preparation',
        currentProgress,
        async () => {
          await this.prepareForRestore(sessionId);
          logs.push('System prepared for restoration');
          return {};
        }
      );
      currentProgress = stepResult.progress;

      // Restaurar manteniendo el backend vivo en modo mantenimiento. Detener el
      // propio contenedor abortaba el proceso a mitad de ejecución.
      stepResult = await this.executeStep(
        sessionId,
        'restore_database',
        currentProgress,
        async () => {
          await this.restoreDatabase(backupFile, sessionId, options.restoreToDatabase);
          logs.push(`Database restored from: ${backupFile}`);
          return {};
        }
      );
      currentProgress = stepResult.progress;

      stepResult = await this.executeStep(
        sessionId,
        'verification',
        currentProgress,
        async () => {
          if (!options.skipDataValidation) {
            await this.verifyRestoration(sessionId);
            logs.push('Data integrity verification completed');
          }
          return {};
        }
      );
      currentProgress = stepResult.progress;
      await this.settingsService.setBoolean('system_maintenanceMode', false);

      // Complete
      const duration = Date.now() - startTime;
      const result: RestoreResult = {
        success: true,
        sessionId,
        message: 'Restauración completada exitosamente',
        backupCreated: preBackupFile,
        restoredFrom: backupFile,
        duration,
        logs
      };

      this.progressGateway.emitCompletion(sessionId, result);
      this.restoreSessions.set(sessionId, {
        ...this.restoreSessions.get(sessionId)!, status: 'completed', progress: 100,
        step: 'completed', message: result.message, finishedAt: new Date(),
      });
      this.logger.log(`Restore completed successfully for session ${sessionId} in ${duration}ms`);

      // Record restore operation
      await this.recordRestoreOperation(options, result);

      return result;

    } catch (error) {
      const duration = Date.now() - startTime;
      const result: RestoreResult = {
        success: false,
        sessionId,
        message: 'Error durante la restauración',
        restoredFrom: '',
        duration,
        error: error.message,
        logs
      };

      this.progressGateway.emitError(sessionId, error.message, { 
        stack: error.stack,
        logs 
      });

      this.logger.error(`Restore failed for session ${sessionId}:`, error);
      this.restoreSessions.set(sessionId, {
        ...(this.restoreSessions.get(sessionId) || {
          progress: currentProgress, step: 'failed', startedAt: new Date(),
        }),
        status: 'failed', message: error.message, finishedAt: new Date(),
      });

      try {
        await this.settingsService.setBoolean('system_maintenanceMode', false);
      } catch (restartError) {
        this.logger.error('Failed to disable maintenance mode after restore error:', restartError);
      }

      await this.recordRestoreOperation(options, result);

      return result;
    }
  }

  private async executeStep(
    sessionId: string,
    stepName: string,
    currentProgress: number,
    stepFunction: () => Promise<any>
  ): Promise<{ progress: number; result: any }> {
    const step = this.restoreSteps.find(s => s.name === stepName);
    if (!step) throw new Error(`Unknown step: ${stepName}`);

    const stepIndex = this.restoreSteps.findIndex(s => s.name === stepName);
    
    this.progressGateway.emitProgress(sessionId, {
      sessionId,
      progress: currentProgress,
      message: step.description,
      step: stepName,
      totalSteps: this.restoreSteps.length,
      currentStep: stepIndex + 1
    });
    this.restoreSessions.set(sessionId, {
      ...(this.restoreSessions.get(sessionId) || { startedAt: new Date() }),
      status: 'active', progress: currentProgress, step: stepName, message: step.description,
    });

    const result = await stepFunction();
    const newProgress = currentProgress + step.weight;

    this.progressGateway.emitProgress(sessionId, {
      sessionId,
      progress: newProgress,
      message: `${step.description} - Completado`,
      step: stepName,
      totalSteps: this.restoreSteps.length,
      currentStep: stepIndex + 1
    });

    return { progress: newProgress, result };
  }

  private async validateAndPrepareBackup(options: RestoreOptions): Promise<string> {
    let backupFile: string;

    if (options.localFilePath) {
      // Use local file directly
      backupFile = options.localFilePath;
      await fs.access(backupFile);
    } else if (options.backupId) {
      // Find backup record and use local path
      const record = await this.backupRepository.findOne({
        where: { id: parseInt(options.backupId) }
      });
      if (!record || !record.localPath) {
        throw new Error('Backup record not found or no local file available');
      }
      backupFile = record.localPath;
      await fs.access(backupFile);
    } else if (options.driveFileId) {
      const tempFile = path.join(this.tempDir, `restore_${uuidv4()}.sql.gz`);
      const success = await this.googleDriveService.downloadBackup(options.driveFileId, tempFile);
      if (!success) {
        throw new Error('No se pudo descargar la copia de seguridad desde Google Drive');
      }
      backupFile = tempFile;
    } else {
      throw new Error('No backup source specified');
    }

    const resolvedBackup = path.resolve(backupFile);
    const allowedRoots = [path.resolve(this.backupDir), path.resolve(this.tempDir)];
    if (!allowedRoots.some((root) => resolvedBackup === root || resolvedBackup.startsWith(`${root}${path.sep}`))) {
      throw new Error('La copia debe estar dentro de los directorios autorizados de backup');
    }
    backupFile = resolvedBackup;

    // Validate file
    const stats = await fs.stat(backupFile);
    if (stats.size === 0) {
      throw new Error('Backup file is empty');
    }

    // Validate file format (should be .sql or .sql.gz)
    const ext = path.extname(backupFile);
    if (!['.sql', '.gz'].includes(ext) && !backupFile.endsWith('.sql.gz')) {
      throw new Error('Invalid backup file format. Expected .sql or .sql.gz');
    }

    return backupFile;
  }

  private async createPreRestoreBackup(sessionId: string): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `pre-restore-${timestamp}.sql.gz`;
    const backupPath = path.join(this.backupDir, backupFileName);

    const command = `docker exec mw-panel-db-prod pg_dump -U mwpanel -d mwpanel --no-owner --no-privileges | gzip > "${backupPath}"`;
    
    await execAsync(command);
    
    // Verify backup was created
    const stats = await fs.stat(backupPath);
    if (stats.size === 0) {
      throw new Error('Failed to create pre-restore backup');
    }

    return backupPath;
  }

  private async prepareForRestore(sessionId: string): Promise<void> {
    await this.settingsService.setBoolean('system_maintenanceMode', true);
    this.logger.log(`Preparing system for restore - session ${sessionId}`);
  }

  private async restoreDatabase(backupFile: string, sessionId: string, targetDb?: string): Promise<void> {
    const dbName = targetDb || 'mwpanel';
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(dbName)) {
      throw new Error('Nombre de base de datos no válido');
    }

    // El dump es SQL plano. Se restaura en una transacción sobre un esquema
    // limpio para evitar duplicados y no dejar una restauración parcial.
    const resetSchemasSql = 'DO $restore$ DECLARE schema_name text; BEGIN FOR schema_name IN SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE $q$pg_%$q$ AND nspname <> $q$information_schema$q$ LOOP EXECUTE format($q$DROP SCHEMA %I CASCADE$q$, schema_name); END LOOP; END $restore$; CREATE SCHEMA public;';
    let command: string;
    if (backupFile.endsWith('.gz')) {
      command = `{ printf '%s\n' '${resetSchemasSql}'; gunzip -c "${backupFile}"; } | docker exec -i mw-panel-db-prod psql -v ON_ERROR_STOP=1 --single-transaction -U mwpanel -d ${dbName}`;
    } else {
      command = `{ printf '%s\n' '${resetSchemasSql}'; sed -n '1,$p' "${backupFile}"; } | docker exec -i mw-panel-db-prod psql -v ON_ERROR_STOP=1 --single-transaction -U mwpanel -d ${dbName}`;
    }

    await execAsync(command);
  }

  private async verifyRestoration(sessionId: string): Promise<void> {
    // Basic verification - check if database is accessible and has data
    try {
      const result = await execAsync(
        'docker exec mw-panel-db-prod psql -v ON_ERROR_STOP=1 -U mwpanel -d mwpanel -tAc "SELECT COUNT(*) FROM users;"'
      );
      
      const userCount = Number(result.stdout.trim());
      if (!Number.isFinite(userCount) || userCount < 1) {
        throw new Error('Database verification failed - no users found');
      }
    } catch (error) {
      throw new Error(`Database verification failed: ${error.message}`);
    }
  }

  private async recordRestoreOperation(options: RestoreOptions, result: RestoreResult): Promise<void> {
    try {
      const record = this.backupRepository.create({
        filename: `restore-operation-${Date.now()}`,
        type: BackupType.LOCAL,
        status: result.success ? BackupRecordStatus.COMPLETED : BackupRecordStatus.FAILED,
        backupStartTime: new Date(Date.now() - result.duration),
        backupEndTime: new Date(),
        logs: result.logs?.join('\n') || '',
        errorMessage: result.error,
        metadata: {
          operation: 'restore',
          sessionId: result.sessionId,
          restoredFrom: result.restoredFrom,
          userId: options.userId,
          duration: result.duration
        }
      });

      await this.backupRepository.save(record);
    } catch (error) {
      this.logger.error('Failed to record restore operation:', error);
    }
  }

  // Utility methods

  async getRestoreHistory(limit: number = 50): Promise<BackupRecord[]> {
    return this.backupRepository.find({
      where: { 
        metadata: { operation: 'restore' } as any 
      },
      order: { createdAt: 'DESC' },
      take: limit
    });
  }

  async generateRestoreToken(userId: string): Promise<string> {
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    this.restoreTokens.set(tokenHash, { userId, expiresAt: Date.now() + 5 * 60 * 1000 });
    return token;
  }

  async validateRestoreToken(token: string, userId: string): Promise<boolean> {
    if (!token || token.length !== 64) return false;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const stored = this.restoreTokens.get(tokenHash);
    if (!stored) return false;
    this.restoreTokens.delete(tokenHash);
    return stored.userId === userId && stored.expiresAt >= Date.now();
  }

  getRestoreStatus(sessionId: string) {
    return this.restoreSessions.get(sessionId) || null;
  }
}
