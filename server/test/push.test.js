const test = require('node:test');
const assert = require('node:assert/strict');

const {
  zonedToUtc,
  zonedParts,
  parseHM,
  dayKeyIn
} = require('../datetime.js');

test('parseHM aceita horários válidos e rejeita inválidos', () => {
  assert.deepEqual(parseHM('09:30'), { hour: 9, minute: 30 });
  assert.deepEqual(parseHM('23:59'), { hour: 23, minute: 59 });
  assert.equal(parseHM('24:00'), null);
  assert.equal(parseHM('12:60'), null);
  assert.equal(parseHM('abc'), null);
  assert.equal(parseHM(''), null);
});

test('zonedToUtc converte horário local para UTC', () => {
  // 09:00 em São Paulo (UTC-3) = 12:00 UTC
  const utc = zonedToUtc(2026, 12, 11, 9, 0, 'America/Sao_Paulo');
  assert.equal(utc.toISOString(), '2026-12-11T12:00:00.000Z');

  // 00:00 em São Paulo = 03:00 UTC do mesmo dia
  const meiaNoite = zonedToUtc(2026, 12, 11, 0, 0, 'America/Sao_Paulo');
  assert.equal(meiaNoite.toISOString(), '2026-12-11T03:00:00.000Z');
});

test('zonedToUtc respeita horário de verão', () => {
  // Janeiro em São Paulo é UTC-3
  const verao = zonedToUtc(2026, 1, 15, 10, 0, 'America/Sao_Paulo');
  assert.equal(verao.toISOString(), '2026-01-15T13:00:00.000Z');
});

test('dayKeyIn usa o dia local do fuso', () => {
  // 02:00 UTC já é 23:00 do dia anterior em São Paulo
  const instante = new Date('2026-12-11T02:00:00.000Z');
  assert.equal(dayKeyIn(instante, 'America/Sao_Paulo'), '2026-12-10');
  assert.equal(dayKeyIn(instante, 'UTC'), '2026-12-11');
});

test('zonedParts devolve as partes da data no fuso', () => {
  const p = zonedParts(new Date('2026-12-11T12:00:00.000Z'), 'America/Sao_Paulo');
  assert.equal(p.year, 2026);
  assert.equal(p.month, 12);
  assert.equal(p.day, 11);
  assert.equal(p.hour, 9);
  assert.equal(p.minute, 0);
});
