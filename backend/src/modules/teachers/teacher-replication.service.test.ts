import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { TeacherReplicationProxyService } from './teacher-replication.service';

test('reenvía el JWT original al endpoint interno sin generar otra identidad', async () => {
  const originalFetch = globalThis.fetch;
  let request: any;
  globalThis.fetch = (async (url: any, init: any) => {
    request = { url: String(url), init };
    return new Response(JSON.stringify([{ localTeacherId: 'local-1', state: 'ready' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as any;
  try {
    const service = new TeacherReplicationProxyService();
    const result: any = await service.getStatus('Bearer original-admin-token');
    assert.equal(result[0].state, 'ready');
    assert.match(request.url, /admin\/secretaria-teacher-replication\/status/);
    assert.equal(request.init.headers.Authorization, 'Bearer original-admin-token');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rechaza una llamada sin sesión administrativa reenviable', async () => {
  const service = new TeacherReplicationProxyService();
  await assert.rejects(() => service.getStatus(''), ForbiddenException);
});

test('convierte un fallo remoto en error seguro y accionable', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: 'detalle interno sensible' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })) as any;
  try {
    const service = new TeacherReplicationProxyService();
    await assert.rejects(
      () => service.getStatus('Bearer original-admin-token'),
      (error: any) => {
        assert.ok(error instanceof ServiceUnavailableException);
        assert.doesNotMatch(error.message, /detalle interno sensible/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

