import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrubForExport } from '../src/lib/dataExport.ts';
import { cleanActivationCode } from '../src/lib/registration.ts';
import { normalizeInviteCode } from '../src/lib/parentAccount.ts';

test('export scrub drops nested guardian contact and credential-shaped keys', () => {
  const out = scrubForExport({
    studyProfile: {
      parentPhone: 'P1', fatherPhone: 'P2', motherName: 'M', whatsappNumber: 'W',
      apiKey: 'K', credential: 'C', otp: '123456', sessionId: 'S',
      privateKey: 'PK', authCookie: 'AC', routineNotes: 'ok'
    },
    lessonKey: 'sec-3|physics|1|2',
    author: 'وزارة التربية والتعليم',
    sessions: [{ id: 's1', titleAr: 'درس' }]
  }) as Record<string, any>;
  assert.deepEqual(out.studyProfile, { routineNotes: 'ok' });
  assert.equal(out.lessonKey, 'sec-3|physics|1|2');
  assert.equal(out.author, 'وزارة التربية والتعليم');
  assert.equal(out.sessions[0].titleAr, 'درس');
});

test('export scrub drops data urls regardless of case or leading space', () => {
  const out = scrubForExport({ a: ' DATA:image/png;base64,ZZZ', b: 'درس' }) as Record<string, unknown>;
  assert.equal(out.a, null);
  assert.equal(out.b, 'درس');
});

test('activation code cleaning accepts Arabic digits and copied spaces', () => {
  assert.equal(cleanActivationCode(' ssp-pro-٢٠٢٦-abcd efgh\tjklm '), 'SSP-PRO-2026-ABCDEFGHJKLM');
  assert.equal(cleanActivationCode('SSP\u200f-PRO-2026-ABCD'), 'SSP-PRO-2026-ABCD');
});

test('guardian invite code accepts Arabic digits typed on an Egyptian keyboard', () => {
  assert.equal(normalizeInviteCode('par-abcd-efgh-jklm-np٢٣'), 'PAR-ABCD-EFGH-JKLM-NP23');
});
