import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync } from 'zlib';
import { TimeMachineBackupService } from './time-machine-backup.service';

describe('TimeMachineBackupService integrity verification', () => {
  let root: string;
  let service: TimeMachineBackupService;

  beforeEach(async () => {
    root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'mw-time-machine-'));
    service = Object.create(TimeMachineBackupService.prototype);
    (service as any).config = {
      hourly: { retain: 24, path: path.join(root, 'hourly') },
      daily: { retain: 4, path: path.join(root, 'daily') },
      weekly: { retain: 4, path: path.join(root, 'weekly') },
      monthly: { retain: 3, path: path.join(root, 'monthly') },
    };
    (service as any).backupContents = {
      hourly: ['database'],
      daily: ['database'],
      weekly: ['database', 'uploads', 'config'],
      monthly: ['database', 'uploads', 'config', 'source'],
    };
  });

  afterEach(async () => {
    await fs.promises.rm(root, { recursive: true, force: true });
  });

  it('verifica metadata y compresión de una copia horaria real', async () => {
    const backupDir = path.join(root, 'hourly', '20260729_120000');
    await fs.promises.mkdir(backupDir, { recursive: true });
    await fs.promises.writeFile(path.join(backupDir, 'metadata.json'), JSON.stringify({
      type: 'hourly',
      contents: ['database'],
    }));
    await fs.promises.writeFile(
      path.join(backupDir, 'database.sql.gz'),
      gzipSync('CREATE TABLE verification_test (id integer);'),
    );

    await expect(service.verifyBackup('hourly', '20260729_120000')).resolves.toEqual({
      valid: true,
      type: 'hourly',
      timestamp: '20260729_120000',
      checkedFiles: ['metadata.json', 'database.sql.gz'],
    });
  });

  it('rechaza una copia cuyo volcado comprimido está corrupto', async () => {
    const backupDir = path.join(root, 'hourly', '20260729_120001');
    await fs.promises.mkdir(backupDir, { recursive: true });
    await fs.promises.writeFile(path.join(backupDir, 'metadata.json'), JSON.stringify({
      type: 'hourly',
      contents: ['database'],
    }));
    await fs.promises.writeFile(path.join(backupDir, 'database.sql.gz'), 'not-a-gzip');

    await expect(service.verifyBackup('hourly', '20260729_120001')).rejects.toThrow('Archivo corrupto');
  });

  it('rechaza identificadores manipulados antes de acceder al sistema de archivos', async () => {
    await expect(service.verifyBackup('hourly', '../monthly')).rejects.toThrow('Identificador de backup no válido');
  });

  it('no presenta como válida una copia de uploads cuando el origen no existe', async () => {
    const outputPath = path.join(root, 'uploads.tar.gz');
    const accessSpy = jest
      .spyOn(fs.promises, 'access')
      .mockRejectedValueOnce(new Error('uploads missing'));
    await expect((service as any).createUploadsBackup(outputPath)).rejects.toThrow();
    accessSpy.mockRestore();
    await expect(fs.promises.access(outputPath)).rejects.toThrow();
  });
});
