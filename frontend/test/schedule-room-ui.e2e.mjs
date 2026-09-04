import assert from 'node:assert/strict';
import { chromium } from '/opt/mundoworld-web/node_modules/.pnpm/playwright@1.58.2/node_modules/playwright/index.mjs';

const baseUrl = process.env.SECRETARIA_URL || 'http://127.0.0.1:4188/';
const screenshotPath = process.env.SECRETARIA_SCREENSHOT
  || '/opt/mw-secretaria/visual-evidence/secretaria-horario-restored-local.png';

const blocks = [
  { id: 'A', groupId: 'G1', weekday: 1, start: '16:30', end: '17:30', room: 'Aula Faro', groupName: 'Historia', teacherId: 'T1', teacherName: 'Ana', color: '#579172', serviceName: 'Historia', version: 'V1' },
  { id: 'B', groupId: 'G2', weekday: 1, start: '17:30', end: '18:30', room: 'Aula Faro', groupName: 'Geografía', teacherId: 'T1', teacherName: 'Ana', color: '#5B93C4', serviceName: 'Geografía', version: 'V1' },
  { id: 'C', groupId: 'G3', weekday: 1, start: '19:00', end: '19:40', room: 'Aula Faro', groupName: 'Lengua', teacherId: 'T1', teacherName: 'Ana', color: '#D57B45', serviceName: 'Lengua', version: 'V1' },
];
const groups = blocks.map((block) => ({ id: block.groupId, name: block.groupName }));
const teachers = [
  { id: 'T1', fullName: 'Ana Actual' },
  { id: 'T2', fullName: 'Luis Nuevo' },
];
const mutations = [];

function json(route, body, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
await context.addInitScript(() => {
  sessionStorage.setItem('secretaria_token', 'x.eyJzdWIiOiJ1MSJ9.x');
  localStorage.setItem('secretaria_view', 'organizacion');
});
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));

await page.route('**/api/secretaria/**', async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  const path = url.pathname.replace('/api/secretaria', '');
  const method = request.method();
  if (path.startsWith('/socket.io')) return json(route, { sid: 'test', upgrades: [], pingInterval: 25000, pingTimeout: 20000 });
  if (method === 'GET' && path === '/auth/me') return json(route, { id: 'u1', email: 'visual@example.invalid', name: 'Visual', secretariaRoles: ['secretaria_admin'] });
  if (method === 'GET' && path === '/schedule/grid') return json(route, { rooms: ['Aula Faro'], blocks });
  if (method === 'GET' && path === '/catalog/groups') return json(route, groups);
  if (method === 'GET' && path === '/teachers') return json(route, teachers);
  if (method === 'GET' && path === '/catalog/services') return json(route, [{ id: 'S1', code: 'HISTORIA', name: 'Historia' }]);
  if (method === 'GET' && path === '/enrollments/board') return json(route, { groups: [], students: [] });
  if (method === 'GET' && path === '/enrollments') return json(route, []);
  if (method === 'PATCH' && path.startsWith('/schedule/')) {
    const id = path.split('/').pop();
    const payload = request.postDataJSON();
    mutations.push({ method, path, payload });
    const block = blocks.find((item) => item.id === id);
    assert.ok(block, `Bloque inexistente: ${id}`);
    Object.assign(block, {
      weekday: payload.weekday,
      room: payload.room,
      start: payload.startTime,
      end: payload.endTime,
      version: 'V2',
    });
    return json(route, { version: 'V2' });
  }
  if (method === 'PATCH' && path.startsWith('/catalog/groups/')) {
    const payload = request.postDataJSON();
    mutations.push({ method, path, payload });
    const groupId = path.split('/').pop();
    const block = blocks.find((item) => item.groupId === groupId);
    const teacher = teachers.find((item) => item.id === payload.teacherId);
    if (block) {
      block.teacherId = payload.teacherId;
      block.teacherName = teacher?.fullName;
    }
    return json(route, { ok: true });
  }
  return json(route, []);
});

try {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByText('Horario por aulas', { exact: true }).waitFor();

  const geometry = await page.evaluate(() => {
    const rect = (selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      if (!box) throw new Error(`No se encontró ${selector}`);
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height };
    };
    const style = (selector) => getComputedStyle(document.querySelector(selector));
    return {
      a: rect('[data-schedule-block-id="A"]'),
      b: rect('[data-schedule-block-id="B"]'),
      c: rect('[data-schedule-block-id="C"]'),
      grid: rect('.mw-room-schedule-grid'),
      axis: rect('.mw-room-schedule-time-header'),
      dayBg: style('.mw-room-schedule-day-header').backgroundColor,
      roomBg: style('.mw-room-schedule-room-header').backgroundColor,
      dayBorder: style('.mw-room-schedule-day-header').borderLeftWidth,
      cardRadius: style('[data-schedule-block-id="A"]').borderRadius,
      cardBorder: style('[data-schedule-block-id="A"]').borderLeftWidth,
      cardFont: style('.mw-room-schedule-block-heading').fontSize,
    };
  });
  assert.ok(Math.abs(geometry.b.top - geometry.a.bottom) <= 0.5, `Hueco artificial: ${geometry.b.top - geometry.a.bottom}px`);
  const scale = geometry.a.height / 60;
  assert.ok(Math.abs((geometry.c.top - geometry.b.bottom) - 30 * scale) <= 1, 'El hueco real de 30 minutos no es proporcional');
  assert.ok(Math.abs(geometry.c.height / 40 - scale) <= 0.02, 'La clase de 40 minutos no es proporcional');
  assert.ok(Math.abs(geometry.grid.width - 526) <= 1, `La rejilla no recuperó su ancho compacto: ${geometry.grid.width}px`);
  assert.ok(Math.abs(geometry.axis.width - 46) <= 1, `El eje no mide 46px: ${geometry.axis.width}px`);
  assert.equal(geometry.dayBg, 'rgb(238, 245, 250)');
  assert.equal(geometry.roomBg, 'rgb(245, 242, 237)');
  assert.equal(geometry.dayBorder, '3px');
  assert.equal(geometry.cardRadius, '4px 4px 0px 0px');
  assert.equal(geometry.cardBorder, '3px');
  assert.equal(geometry.cardFont, '11px');
  await page.screenshot({ path: screenshotPath, fullPage: true });

  const historyMenu = page.getByRole('button', { name: 'Opciones de Historia' });
  const beforeMenuBox = await page.locator('[data-schedule-block-id="A"]').boundingBox();
  await historyMenu.click();
  await page.getByRole('menuitem', { name: 'Editar día, aula y horas' }).click();
  const editDialog = page.getByRole('dialog', { name: /Editar horario · Historia/ });
  await editDialog.waitFor();
  assert.equal(mutations.length, 0, 'Abrir el menú inició una mutación');
  await editDialog.locator('input[type="time"]').nth(0).fill('16:30');
  await editDialog.locator('input[type="time"]').nth(1).fill('17:30');
  await editDialog.getByRole('button', { name: 'Guardar' }).click();
  await editDialog.waitFor({ state: 'hidden' });
  assert.deepEqual(mutations[0], {
    method: 'PATCH',
    path: '/schedule/A',
    payload: { weekday: 1, room: 'Aula Faro', startTime: '16:30', endTime: '17:30', expectedVersion: 'V1' },
  });

  await historyMenu.click();
  await page.getByRole('menuitem', { name: 'Cambiar profesor' }).click();
  const teacherDialog = page.getByRole('dialog', { name: 'Cambiar profesor del grupo' });
  await teacherDialog.waitFor();
  await teacherDialog.locator('.ant-select-selector').click();
  await page.getByText('Luis Nuevo', { exact: true }).click();
  await teacherDialog.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('👤 Luis Nuevo', { exact: true }).waitFor();
  assert.deepEqual(mutations[1], {
    method: 'PATCH',
    path: '/catalog/groups/G1',
    payload: { teacherId: 'T2' },
  });

  const afterMenuBox = await page.locator('[data-schedule-block-id="A"]').boundingBox();
  assert.ok(beforeMenuBox && afterMenuBox, 'No se pudo medir la tarjeta antes/después');
  assert.ok(Math.abs(afterMenuBox.height - beforeMenuBox.height) <= 0.5, 'Usar el menú alteró la duración visual');
  assert.deepEqual(pageErrors, [], `Errores en página: ${pageErrors.join('; ')}`);

  process.stdout.write(`${JSON.stringify({
    artificialGapPx: geometry.b.top - geometry.a.bottom,
    realThirtyMinuteGapPx: geometry.c.top - geometry.b.bottom,
    fortyMinuteHeightPx: geometry.c.height,
    minuteScale: scale,
    gridWidthPx: geometry.grid.width,
    menuMutations: mutations,
    screenshotPath,
  }, null, 2)}\n`);
} finally {
  await browser.close();
}
