import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { account, average, calc, findParties, oilFromRetest, round } from './calc.js';
import { workbook } from './xlsx.js';

const row = { bags: 250, weight: 150, bag_kg: 1, oil: 14, rate: 100, bag_rate: 5 };
const sale = (id, party_id, date, more) => { const s = { id, party_id, date, ...row, ...more }; return { ...s, ...calc(s) }; };

test('matches row 4 of the Excel sheet', () => {
  assert.deepEqual(calc(row), { net: 147.5, amount: 206500, bardana: 1250, total: 207750 });
});

test('FFA cut is subtracted, and typed text with commas works', () => {
  assert.equal(calc({ ...row, weight: ' 1,50 ', rate: '1,00', ffa_cut: '750' }).total, 207000);
  assert.equal(calc({ ...row, oil: '', rate: null }).total, 1250);
});

test('oil from the retest: less 1, then half of what is above 15', () => {
  assert.deepEqual([16, 18, 15, 14, '17', 17.5, '', null].map(oilFromRetest), [15, 16, 14, 13, 15.5, 15.75, '', '']);
});

test('averages skip sales without a figure', () => {
  assert.equal(average([{ oil: 14 }, { oil: null }, { oil: 15.5 }], 'oil'), 14.75);
  assert.equal(average([], 'oil'), null);
});

test('rounds to the paisa like Excel', () => {
  assert.deepEqual([8.575, 1.005, 2.675, 1000000.125, 0].map((n) => round(n)), [8.58, 1.01, 2.68, 1000000.13, 0]);
});

test('an account carries the balance in from before the first date', () => {
  const data = {
    sales: [sale(1, 1, '2026-11-20'), sale(2, 1, '2026-12-25'), sale(3, 2, '2026-12-25')],
    payments: [{ id: 1, party_id: 1, date: '2026-11-30', amount: 100000 }, { id: 2, party_id: 1, date: '2026-12-31', amount: 50000 }],
  };
  const all = account(data, 1);
  assert.deepEqual([all.opening, all.sold, all.received, all.balance], [0, 415500, 150000, 265500]);
  const december = account(data, 1, { from: '2026-12-01', to: '2026-12-30' });
  assert.deepEqual([december.opening, december.sold, december.received, december.balance], [107750, 207750, 0, 315500]);
  assert.equal(account(data).sales.length, 3);
});

test('party search', () => {
  const parties = ['Balaji Oils', 'New Sukh Traders', 'Sukhdev', 'Shree Balaji'].map((name) => ({ name }));
  const names = (q) => findParties(parties, q).map((p) => p.name);
  assert.deepEqual(names('sukh'), ['Sukhdev', 'New Sukh Traders']);
  assert.deepEqual(names('  oil BALA '), ['Balaji Oils']);
  assert.deepEqual(names('xyz'), []);
  assert.equal(names('').length, 4);
});

test('Excel export keeps the sheet formulas and awkward names', () => {
  const data = { sales: [sale(1, 1, '2026-12-25', { lot_no: 'PR26', ffa: '20', bag_kg: 0.8 })], payments: [{ party_id: 1, date: '2026-12-02', particular: 'A & B <cash>', amount: 100000 }] };
  const names = ["O'Brien [Mill] / Sons", 'x'.repeat(40), 'X'.repeat(40), 'History', "''"];
  const files = unzipSync(workbook(names.map((name, i) => ({ name, ...account(data, i + 1) }))));
  const xml = (f) => strFromU8(files[f]);
  assert.match(xml('xl/worksheets/sheet2.xml'), /<f>E4-\(D4\*0\.8\/100\)<\/f><v>148<\/v>/);
  assert.match(xml('xl/worksheets/sheet2.xml'), /<f>K4\+L4-N4<\/f><v>208450<\/v>/);
  assert.match(xml('xl/worksheets/sheet2.xml'), /<c r="M4" s="\d+"><v>20<\/v>/);
  assert.match(xml('xl/worksheets/sheet2.xml'), /AVERAGE\(I4:I5\)/);
  assert.match(xml('xl/sharedStrings.xml'), /A &#38; B &#60;cash&#62;/);
  const sheets = [...xml('xl/workbook.xml').matchAll(/sheet name="([^"]+)"/g)].map((m) => m[1].replaceAll('&#39;', "'"));
  assert.deepEqual(sheets, ['Summary', "O'Brien  Mill    Sons", 'x'.repeat(31), `${'X'.repeat(26)} (2)`, 'History (2)', 'Party']);
});
