import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECRETARIA_ROLES } from '../../common/secretaria-auth.guard';
import { CatalogController } from './catalog.controller';

test('la operación de enlace está limitada exclusivamente a secretaria_admin', () => {
  const roles = Reflect.getMetadata(
    SECRETARIA_ROLES,
    CatalogController.prototype.linkMwPanelYear,
  );

  assert.deepEqual(roles, ['secretaria_admin']);
});

test('el endpoint delega el id de Secretaría sin aceptar un id MW elegido por el cliente', async () => {
  const calls: string[] = [];
  const linkService = {
    linkExact: async (id: string) => {
      calls.push(id);
      return { status: 'already_linked', changed: false };
    },
  };
  const controller = new CatalogController(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    linkService as any,
  );

  const result = await controller.linkMwPanelYear('secretaria-year-id');

  assert.deepEqual(calls, ['secretaria-year-id']);
  assert.deepEqual(result, { status: 'already_linked', changed: false });
});
