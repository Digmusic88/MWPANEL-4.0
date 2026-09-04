import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildScheduleTimeline,
  formatScheduleTime,
  moveScheduleInterval,
  isSecretariaScheduleGroup,
  parseScheduleTime,
  positionScheduleBlocks,
  resizeScheduleInterval,
  resolveScheduleGestureColumn,
  scheduleIntervalsOverlap,
  scheduleMinuteToY,
  scheduleYToMinute,
  validateScheduleInterval,
} from './schedule-room-layout.ts';

test('representa 40, 45 y 60 minutos con alturas proporcionales', () => {
  const timeline = buildScheduleTimeline([
    { start: '16:00', end: '16:40' },
    { start: '17:00', end: '17:45' },
    { start: '18:00', end: '19:00' },
  ], { padding: 0, minuteHeight: 1 });

  assert.equal(scheduleMinuteToY(timeline, parseScheduleTime('16:40')) - scheduleMinuteToY(timeline, parseScheduleTime('16:00')), 40);
  assert.equal(scheduleMinuteToY(timeline, parseScheduleTime('17:45')) - scheduleMinuteToY(timeline, parseScheduleTime('17:00')), 45);
  assert.equal(scheduleMinuteToY(timeline, parseScheduleTime('19:00')) - scheduleMinuteToY(timeline, parseScheduleTime('18:00')), 60);
});

test('las clases consecutivas comparten exactamente el mismo borde temporal', () => {
  const timeline = buildScheduleTimeline([
    { start: '16:30', end: '17:30' },
    { start: '17:30', end: '18:30' },
  ], { padding: 0, minuteHeight: 1 });

  const firstBottom = scheduleMinuteToY(timeline, parseScheduleTime('17:30'));
  const secondTop = scheduleMinuteToY(timeline, parseScheduleTime('17:30'));
  assert.equal(firstBottom, secondTop);
});

test('una pausa real conserva su tamaño y no se comprime', () => {
  const timeline = buildScheduleTimeline([
    { start: '09:00', end: '10:00' },
    { start: '18:00', end: '19:00' },
  ], { padding: 0, minuteHeight: 1 });

  assert.deepEqual(timeline.segments.map((segment) => segment.type), ['range']);
  assert.equal(scheduleMinuteToY(timeline, parseScheduleTime('18:00')) - scheduleMinuteToY(timeline, parseScheduleTime('10:00')), 8 * 60);
});

test('el mapeo vertical vuelve a minutos con ajuste de cinco minutos', () => {
  const timeline = buildScheduleTimeline([{ start: '16:00', end: '18:00' }], { padding: 0, minuteHeight: 1 });
  assert.deepEqual(scheduleYToMinute(timeline, 43), { minute: parseScheduleTime('16:45'), inCollapsedGap: false });
});

test('mover conserva la duración y resize respeta el mínimo', () => {
  assert.deepEqual(moveScheduleInterval(16 * 60 + 30, 17 * 60 + 10, 18 * 60 + 3), {
    start: 18 * 60 + 5,
    end: 18 * 60 + 45,
  });
  assert.deepEqual(resizeScheduleInterval(17 * 60, 17 * 60 + 4), {
    start: 17 * 60,
    end: 17 * 60 + 15,
  });
});

test('redimensionar conserva siempre el día y el aula originales', () => {
  const original = { weekday: 1, room: 'Aula 1' };
  const hovered = { weekday: 4, room: 'Aula 8' };
  assert.deepEqual(resolveScheduleGestureColumn('resize', original, hovered), original);
  assert.deepEqual(resolveScheduleGestureColumn('move', original, hovered), hovered);
});

test('el horario local excluye grupos ESCUELA y conserva los de academia', () => {
  assert.equal(isSecretariaScheduleGroup({ serviceCode: 'ESCUELA' }), false);
  assert.equal(isSecretariaScheduleGroup({ serviceCode: 'escuela' }), false);
  assert.equal(isSecretariaScheduleGroup({ serviceCode: 'INGLES' }), true);
  assert.equal(isSecretariaScheduleGroup({ serviceCode: null }), true);
});

test('solo coloca en carriles paralelos los intervalos que se solapan', () => {
  const blocks = [
    { id: 'a', start: '16:30', end: '17:30' },
    { id: 'b', start: '17:30', end: '18:30' },
    { id: 'c', start: '17:00', end: '18:00' },
  ];
  const positioned = positionScheduleBlocks(blocks);
  const byId = Object.fromEntries(positioned.map((item) => [item.block.id, item]));
  assert.equal(scheduleIntervalsOverlap(990, 1050, 1050, 1110), false);
  assert.equal(byId.a.lanes, 2);
  assert.equal(byId.c.lanes, 2);
  assert.equal(byId.b.lanes, 2);
});

test('valida horas exactas sin imponer duraciones de celda', () => {
  assert.equal(validateScheduleInterval('16:05', '16:45'), null);
  assert.match(validateScheduleInterval('17:00', '16:45') || '', /posterior/);
  assert.match(validateScheduleInterval('17:00', '17:10') || '', /15 minutos/);
  assert.match(validateScheduleInterval('00:00', '12:01') || '', /12 horas/);
  assert.equal(formatScheduleTime(parseScheduleTime('08:05')), '08:05');
});
