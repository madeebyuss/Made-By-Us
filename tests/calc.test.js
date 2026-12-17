import test from 'node:test'; import assert from 'node:assert/strict';
import { milestones, pendingFor, toCSV, csvCell, docId, sum } from '../shared/calc.js';
test('milestones sum exactly to the total', () => { for (const t of [75000, 100, 33333.33, 1]) { const m = milestones(t); assert.equal(Math.round((m.advance + m.demo + m.final) * 100), Math.round(t * 100)); } });
test('pendingFor never goes negative and sums payments', () => { const c = { id: 'a', total: 1000 }; assert.equal(pendingFor(c, [{ clientId: 'a', amount: 400 }, { clientId: 'b', amount: 999 }]), 600); assert.equal(pendingFor(c, [{ clientId: 'a', amount: 5000 }]), 0); });
test('csv escapes quotes, commas and formula injection', () => { assert.equal(csvCell('a,b'), '"a,b"'); assert.equal(csvCell('say "hi"'), '"say ""hi"""'); assert.equal(csvCell('=SUM(A1)'), '"\'=SUM(A1)"'); assert.ok(toCSV(['h'], [['x']]).startsWith('\ufeff')); });
test('document ids', () => { assert.equal(docId('QT', 7, 2026), 'MBU-QT-2026-007'); assert.equal(sum([{ amount: '2.5' }, { amount: 'x' }]), 2.5); });
