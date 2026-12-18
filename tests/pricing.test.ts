import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRICES, DURATIONS, priceFor, savingsPercent, monthLabel } from '../src/lib/pricing.ts';
import { planRequestUrl } from '../src/lib/plans.ts';
import { ACADEMIC_STAGES } from '../src/data/academicStages.ts';

test('agreed price list', () => {
  assert.deepEqual([...DURATIONS], [1, 3, 6, 10, 12]);
  assert.equal(priceFor('Basic', 1), 20);
  assert.equal(priceFor('Pro', 12), 365);
  assert.equal(priceFor('Elite VIP', 6), 270);
  assert.equal(priceFor('Elite', 10), 750);
  assert.equal(priceFor('Free', 1), null);
  assert.equal(priceFor('Basic', 2), null);
});

test('a longer period never costs less in total, and beats paying monthly', () => {
  for (const plan of Object.keys(PRICES) as (keyof typeof PRICES)[]) {
    let prev = 0;
    for (const m of DURATIONS) {
      assert.ok(PRICES[plan][m] > prev, `${plan} ${m}`);
      if (m > 1) assert.ok(PRICES[plan][m] < PRICES[plan][1] * m, `${plan} ${m} discount`);
      prev = PRICES[plan][m];
    }
  }
  assert.equal(savingsPercent('Basic', 1), 0);
  assert.equal(monthLabel(12, true), 'سنة');
});

test('subscribe request carries plan, duration and price', () => {
  const text = decodeURIComponent(
    planRequestUrl('subscribe', 'Pro', { name: 'Ali' }, true, { months: 6, price: 150, monthsLabel: '6 شهور' }).split(/[?&](?:text|body)=/)[1]
  );
  assert.match(text, /دحيح/); // الاسم المعروض لباقة Pro
  assert.match(text, /المدة: 6 شهور/);
  assert.match(text, /السعر: 150 جنيه/);
  const en = decodeURIComponent(planRequestUrl('subscribe', 'Basic', {}, false, { months: 1, price: 20 }).split(/[?&](?:text|body)=/)[1]);
  assert.match(en, /Price: 20 EGP/);
});

test('university is no longer a selectable stage', () => {
  assert.ok(!ACADEMIC_STAGES.some(s => s.id === 'university'));
  assert.equal(ACADEMIC_STAGES.length, 6);
});
