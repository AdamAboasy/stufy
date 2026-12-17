import assert from 'node:assert/strict';
import test from 'node:test';
import { signInResult } from '../app/_lib/sign-in-result';
import type { AppSession } from '../../src/lib/authService';

const session = (role: AppSession['role']): AppSession => ({ uid: 'test-user', email: 'test@example.com', role });

test('superadmins and admins land in their designated sections', () => {
  assert.deepEqual(signInResult('admin', { ok: true, session: session('SUPER_ADMIN') }), { success: true, href: '/admins' });
  assert.deepEqual(signInResult('admin', { ok: true, session: session('STUDENT_ADMIN') }), { success: true, href: '/students' });
});

test('admin sign-in never routes someone without a verified admin result', () => {
  const failed = { ok: false, error: 'البريد أو كلمة المرور غير صحيحة.' };
  assert.deepEqual(signInResult('admin', failed), { success: false, error: failed.error });
  for (const result of [{ ok: true }, { ok: true, session: session('STUDENT') }]) {
    const outcome = signInResult('admin', result);
    assert.equal(outcome.success, false);
    assert.ok('error' in outcome && outcome.error);
    assert.ok(!('href' in outcome));
  }
});

test('the student portal still lands on the student dashboard', () => {
  assert.deepEqual(signInResult('student', { ok: true, session: session('STUDENT') }), { success: true, href: '/student_dashboard' });
  assert.deepEqual(signInResult('student', { ok: true, session: session('STUDENT_ADMIN') }), { success: true, href: '/student_dashboard' });
});
