import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordIssue, passwordIssueMessage } from '../src/lib/passwordPolicy.ts';

test('password policy for new accounts', () => {
  assert.equal(passwordIssue('abc123'), 'short');
  assert.equal(passwordIssue('aaaaaaaa'), 'repeated');
  assert.equal(passwordIssue('12345678'), 'common');
  assert.equal(passwordIssue('Password'.toLowerCase()), 'short');
  assert.equal(passwordIssue('PASSWORD1'), 'common');
  assert.equal(passwordIssue('Nile-2026-sun'), null);
  assert.ok(passwordIssueMessage('short', true).includes('8'));
  assert.equal(passwordIssueMessage(null, false), '');
});
