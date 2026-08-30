import { BadRequestException, NotImplementedException } from '@nestjs/common';
import { LocalBackupController } from './local-backup.controller';

describe('LocalBackupController safety', () => {
  const controller = Object.create(LocalBackupController.prototype) as LocalBackupController;
  (controller as any).backupDir = '/app/backups';

  it('rechaza nombres que puedan escapar del directorio de backups', () => {
    expect(() => (controller as any).resolveBackupPath('../../etc/passwd')).toThrow(BadRequestException);
  });

  it('no presenta como segura una restauración directa no transaccional', async () => {
    await expect(controller.restoreBackup('mw_panel_full_backup_20260729_120000.tar.gz'))
      .rejects.toBeInstanceOf(NotImplementedException);
  });

  it('rechaza archivos tar con recorridos de ruta', async () => {
    jest.spyOn(controller as any, 'runTar').mockResolvedValueOnce('../outside\n');
    await expect((controller as any).extractBackupArchive('/app/backups/safe.tar.gz', '/tmp/test'))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});
