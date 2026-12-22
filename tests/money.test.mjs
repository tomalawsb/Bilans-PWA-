// F4: sumy w groszach, bez „-0,00 zł”.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers/env.mjs';

const money = await load('money');
const { summarize } = await load('reports');

test('10 × 0,10 zł przychodu − 1,00 zł wydatku = dokładnie 0', () => {
  const entries = [...Array.from({ length: 10 }, () => ({ entryType: 'przychód', amount: 0.1 })), { entryType: 'wydatek', amount: 1 }];
  const total = summarize(entries);
  assert.equal(total.income, 1);
  assert.equal(total.expense, 1);
  assert.equal(total.balance, 0);
  assert.ok(!Object.is(total.balance, -0));
  assert.equal(money.formatMoney(total.balance), '0,00 zł');
});

test('formatMoney nie pokazuje „-0,00 zł”', () => {
  for (const value of [-1.1e-16, -0, -0.004, '-0']) assert.equal(money.formatMoney(value), '0,00 zł', String(value));
  assert.match(money.formatMoney(-5), /^[-−]5,00 zł$/);
  assert.match(money.formatMoney(1234.5), /^1\s?234,50 zł$/);
});

test('sumMoney i toCents', () => {
  assert.equal(money.sumMoney([0.1, 0.2]), 0.3);
  assert.equal(money.sumMoney([19.99, 0.01, '5']), 25);
  assert.equal(money.toCents(1.005), 101);
  assert.equal(money.toCents('abc'), 0);
  assert.equal(money.fromCents(-0), 0);
});
