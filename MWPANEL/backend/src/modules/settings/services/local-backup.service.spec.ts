import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createHash } from 'crypto';
import { LocalBackupService } from './local-backup.service';

describe('LocalBackupService safety', () => {
  it('calcula el checksum mediante streaming', async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'mw-local-backup-'));
    const file = path.join(root, 'archive.tar.gz');
    const content = Buffer.alloc(1024 * 1024, 7);
    await fs.promises.writeFile(file, content);
    const service = Object.create(LocalBackupService.prototype);

    await expect((service as any).calculateChecksum(file)).resolves.toBe(
      createHash('sha256').update(content).digest('hex'),
    );
    await fs.promises.rm(root, { recursive: true, force: true });
  });
});
