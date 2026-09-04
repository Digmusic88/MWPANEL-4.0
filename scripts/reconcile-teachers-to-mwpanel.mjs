#!/usr/bin/env node
/**
 * Backfill operado exclusivamente a través de la API autorizada.
 *
 * Por defecto solo previsualiza. Para escribir exige --apply de forma explícita.
 * El JWT se lee desde un fichero para evitar que aparezca en el historial del shell.
 *
 * Ejemplo (dry-run):
 *   MW_REPLICATION_TOKEN_FILE=/run/secrets/admin.jwt node scripts/reconcile-teachers-to-mwpanel.mjs
 * Ejemplo (aplicar únicamente los casos seguros):
 *   MW_REPLICATION_TOKEN_FILE=/run/secrets/admin.jwt node scripts/reconcile-teachers-to-mwpanel.mjs --apply
 */
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const baseUrl = (process.env.SECRETARIA_API_URL || 'http://127.0.0.1:3010/api/secretaria').replace(/\/$/, '');
const tokenFile = process.env.MW_REPLICATION_TOKEN_FILE;

if (!tokenFile) {
  throw new Error('Define MW_REPLICATION_TOKEN_FILE con la ruta a un JWT de administrador.');
}

const token = (await readFile(tokenFile, 'utf8')).trim();
if (!token) throw new Error('El fichero de token está vacío.');

async function request(path, init = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || `Solicitud rechazada (${response.status})`);
  return body;
}

const statuses = await request('/teacher-replication/status?includeInactive=true');
const candidates = statuses.filter((item) => item.state === 'ready').map((item) => item.localTeacherId);
const blocked = statuses.filter((item) => !item.actionable && item.state !== 'linked');

let previewActionable = 0;
let previewBlocked = 0;
const batches = [];
for (let offset = 0; offset < candidates.length; offset += 100) {
  const teacherIds = candidates.slice(offset, offset + 100);
  const correlationId = randomUUID();
  const preview = await request('/teacher-replication/preview', {
    method: 'POST',
    body: JSON.stringify({ teacherIds, correlationId }),
  });
  previewActionable += preview.actionable;
  previewBlocked += preview.blocked;
  batches.push({ teacherIds, correlationId });
}

console.log(JSON.stringify({
  mode: apply ? 'apply' : 'dry-run',
  candidates: candidates.length,
  actionable: previewActionable,
  blocked: blocked.length + previewBlocked,
}, null, 2));
if (!candidates.length || !apply) process.exit(0);

let succeeded = 0;
let failed = 0;
for (const batch of batches) {
  const result = await request('/teacher-replication/reconcile', {
    method: 'POST',
    body: JSON.stringify({
      teacherIds: batch.teacherIds,
      correlationId: batch.correlationId,
      mode: 'backfill',
    }),
  });
  succeeded += result.succeeded;
  failed += result.failed;
}

console.log(JSON.stringify({ completed: true, succeeded, failed }, null, 2));
if (failed) process.exitCode = 2;
