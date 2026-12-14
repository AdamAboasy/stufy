import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanParams, EVENT_PARAMS } from '../src/lib/analyticsEvents.ts';

test('no event ever carries an email, a name or a phone number', () => {
  const forbidden = ['email', 'name', 'nameAr', 'nameEn', 'phone', 'phoneNumber', 'fullName', 'uid'];
  for (const event of Object.keys(EVENT_PARAMS) as (keyof typeof EVENT_PARAMS)[]) {
    const payload = {
      email: 'a@b.com', name: 'x', nameAr: 'س', nameEn: 'x', phone: '010',
      phoneNumber: '010', fullName: 'x', uid: 'abc',
      step: 2, lang: 'ar'
    };
    const cleaned = cleanParams(event, payload);
    for (const key of forbidden) {
      assert.equal(key in cleaned, false, `${event} leaked ${key}`);
    }
  }
});

test('a whitelisted parameter survives, an unknown one does not', () => {
  assert.deepEqual(cleanParams('signup_step', { step: 3, lang: 'ar', email: 'a@b.com' }), { step: 3, lang: 'ar' });
  assert.deepEqual(cleanParams('plans_opened', { from: 'dashboard', secret: 'x' }), { from: 'dashboard' });
  assert.deepEqual(cleanParams('entry_view', { lang: 'ar', step: 1 }), { lang: 'ar' });
});

test('objects, arrays and null are dropped instead of being sent', () => {
  const cleaned = cleanParams('signup_error', {
    step: { nested: true } as unknown as number,
    kind: ['a'] as unknown as string
  });
  assert.deepEqual(cleaned, {});
});

test('long strings are cut so an event cannot smuggle a document', () => {
  const long = 'x'.repeat(500);
  const cleaned = cleanParams('plans_opened', { from: long });
  assert.equal(typeof cleaned.from, 'string');
  assert.equal((cleaned.from as string).length, 60);
});
