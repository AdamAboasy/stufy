import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DONE_AT_SOURCES,
  doneAtSourceLabel,
  isDoneAtSource,
  parseSessionSourceUrl,
  sessionSourceLabel,
  withSessionDoneSource,
  withSessionSourceUrl
} from '../src/lib/sessionSource.ts';
import { toggleSessionCompletion } from '../src/lib/spacedReview.ts';
import type { GeneratedPlan, StudySession } from '../src/types/index.ts';

const s = (id: string, extra: Partial<StudySession> = {}): StudySession => ({
  id, dayIndex: 0, date: '2026-12-20', subjectId: 'physics', subjectNameAr: 'الفيزياء',
  chapterTitle: 'Chapter', chapterTitleAr: 'الباب', pageFrom: 10, pageTo: 18,
  durationMinutes: 60, kind: 'study', roundNumber: 0,
  title: 'Physics lesson', titleAr: 'درس فيزياء', isCompleted: false, ...extra
});
const plan = (sessions: StudySession[]): GeneratedPlan =>
  ({ id: 'p', examDate: '2027-01-15', dailyMinutes: 120, startDate: '2026-12-01', sessions } as unknown as GeneratedPlan);

test('empty and whitespace-only input is empty, not a link', () => {
  assert.deepEqual(parseSessionSourceUrl(''), { ok: false, reason: 'empty' });
  assert.deepEqual(parseSessionSourceUrl('   \n\t '), { ok: false, reason: 'empty' });
});

test('valid platform links pass, trimmed, http and https both', () => {
  const https = parseSessionSourceUrl('  https://platform.example.com/lesson/42?x=1  ');
  assert.equal(https.ok, true);
  if (https.ok) {
    assert.equal(https.url, 'https://platform.example.com/lesson/42?x=1');
    assert.equal(https.kind, 'web');
    assert.equal(https.host, 'platform.example.com');
  }
  const http = parseSessionSourceUrl('http://lessons.example.edu.eg/a');
  assert.equal(http.ok, true);
  if (http.ok) assert.equal(http.url, 'http://lessons.example.edu.eg/a');
});

test('a link pasted without a scheme becomes https', () => {
  const bare = parseSessionSourceUrl('www.example.com/lesson/1');
  assert.equal(bare.ok, true);
  if (bare.ok) assert.equal(bare.url, 'https://www.example.com/lesson/1');
  const protocolRelative = parseSessionSourceUrl('//example.com/lesson/1');
  assert.equal(protocolRelative.ok, true);
  if (protocolRelative.ok) assert.equal(protocolRelative.url, 'https://example.com/lesson/1');
});

test('dangerous and non-web schemes are rejected', () => {
  for (const bad of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    'file:///etc/passwd',
    'ftp://example.com/lesson',
    'blob:https://example.com/1234',
    'vbscript:msgbox(1)'
  ]) {
    assert.deepEqual(parseSessionSourceUrl(bad), { ok: false, reason: 'scheme' }, bad);
  }
});

test('garbage, spaces, credentials and dotless hosts are invalid', () => {
  for (const bad of [
    'not a link',
    'https://exa mple.com/lesson',
    'https://user:pass@example.com/lesson',
    'https://localhost:5173/lesson',
    'https://intranet/lesson',
    'https://'
  ]) {
    const r = parseSessionSourceUrl(bad);
    assert.equal(r.ok, false, bad);
    if (!r.ok) assert.equal(r.reason, 'invalid', bad);
  }
  const tooLong = parseSessionSourceUrl(`https://example.com/${'a'.repeat(2100)}`);
  assert.deepEqual(tooLong, { ok: false, reason: 'too-long' });
});

test('youtube variants normalize to one watch link', () => {
  const id = 'dQw4w9WgXcQ';
  for (const raw of [
    `https://www.youtube.com/watch?v=${id}&feature=share`,
    `https://youtube.com/watch?v=${id}`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc123`,
    `youtu.be/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/live/${id}?feature=share`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `  https://music.youtube.com/watch?v=${id}  `
  ]) {
    const r = parseSessionSourceUrl(raw);
    assert.equal(r.ok, true, raw);
    if (r.ok) {
      assert.equal(r.url, `https://www.youtube.com/watch?v=${id}`, raw);
      assert.equal(r.kind, 'youtube', raw);
    }
  }
});

test('youtube start time and playlist survive normalization', () => {
  const r = parseSessionSourceUrl('https://youtu.be/dQw4w9WgXcQ?t=90&list=PLabc123');
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabc123&t=90');
  const shorts = parseSessionSourceUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share');
  assert.equal(shorts.ok, true);
  if (shorts.ok) assert.equal(shorts.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
});

test('a youtube channel or playlist link is kept as-is over https', () => {
  const channel = parseSessionSourceUrl('http://www.youtube.com/@SomeTeacher');
  assert.equal(channel.ok, true);
  if (channel.ok) {
    assert.equal(channel.kind, 'youtube');
    assert.equal(channel.url, 'https://www.youtube.com/@SomeTeacher');
  }
  const playlist = parseSessionSourceUrl('https://www.youtube.com/playlist?list=PLabc123');
  assert.equal(playlist.ok, true);
  if (playlist.ok) assert.equal(playlist.url, 'https://www.youtube.com/playlist?list=PLabc123');
});

test('source label names youtube and shows the host otherwise', () => {
  assert.equal(sessionSourceLabel('https://youtu.be/dQw4w9WgXcQ', true), 'درس يوتيوب');
  assert.equal(sessionSourceLabel('https://youtu.be/dQw4w9WgXcQ', false), 'YouTube lesson');
  assert.equal(sessionSourceLabel('https://www.platform.example.com/x', true), 'platform.example.com');
  assert.equal(sessionSourceLabel('javascript:alert(1)', true), 'مصدر الدرس');
});

test('done-at sources have honest Egyptian labels', () => {
  assert.deepEqual(DONE_AT_SOURCES.map(x => x.id), ['centre', 'lesson', 'youtube', 'platform']);
  assert.equal(doneAtSourceLabel('centre', true), 'في السنتر');
  assert.equal(doneAtSourceLabel('lesson', true), 'حصة');
  assert.equal(doneAtSourceLabel('youtube', true), 'يوتيوب');
  assert.equal(doneAtSourceLabel('platform', true), 'منصة مدرس');
  assert.equal(doneAtSourceLabel('centre', false), 'At the centre');
  assert.equal(doneAtSourceLabel(undefined, true), null);
  assert.equal(isDoneAtSource('centre'), true);
  assert.equal(isDoneAtSource('teacher'), false);
  assert.equal(isDoneAtSource(undefined), false);
});

test('attaching, changing and removing a source keeps other sessions untouched', () => {
  const p = plan([s('a'), s('b')]);
  const attached = withSessionSourceUrl(p, 'a', 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(attached.sessions[0].sourceUrl, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(attached.sessions[1], p.sessions[1]);
  assert.equal(p.sessions[0].sourceUrl, undefined);

  const changed = withSessionSourceUrl(attached, 'a', 'https://platform.example.com/1');
  assert.equal(changed.sessions[0].sourceUrl, 'https://platform.example.com/1');

  const removed = withSessionSourceUrl(changed, 'a', null);
  assert.equal('sourceUrl' in removed.sessions[0], false);
  // مفيش undefined في أي حقل — Firestore بيرفضها
  assert.equal(Object.values(removed.sessions[0]).includes(undefined), false);

  assert.equal(withSessionSourceUrl(p, 'missing', 'https://example.com'), p);
});

test('recording and clearing where it was done, without undefined', () => {
  const p = plan([s('a', { isCompleted: true, completedAt: '2026-12-20' })]);
  const marked = withSessionDoneSource(p, 'a', 'centre');
  assert.equal(marked.sessions[0].doneAtSource, 'centre');
  const cleared = withSessionDoneSource(marked, 'a', null);
  assert.equal('doneAtSource' in cleared.sessions[0], false);
  assert.equal(Object.values(cleared.sessions[0]).includes(undefined), false);
  assert.equal(withSessionDoneSource(p, 'missing', 'youtube'), p);
});

test('un-completing a session clears done-at and completedAt but keeps its source link', () => {
  const done = s('a', {
    isCompleted: true,
    completedAt: '2026-12-20',
    doneAtSource: 'youtube',
    sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  });
  const r = toggleSessionCompletion(plan([done]), 'a', '2026-12-20', []);
  const after = r.plan.sessions.find(x => x.id === 'a')!;
  assert.equal(after.isCompleted, false);
  assert.equal('completedAt' in after, false);
  assert.equal('doneAtSource' in after, false);
  assert.equal(after.sourceUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(Object.values(after).includes(undefined), false);
});

test('spaced reviews of a linked lesson carry the same source link', () => {
  const lesson = s('a', { sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  const r = toggleSessionCompletion(plan([lesson]), 'a', '2026-12-20', []);
  const reviews = r.plan.sessions.filter(x => x.spacedReviewOf === 'a');
  assert.equal(reviews.length, 3);
  for (const rev of reviews) {
    assert.equal(rev.sourceUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal('doneAtSource' in rev, false);
  }
  const unlinked = toggleSessionCompletion(plan([s('b')]), 'b', '2026-12-20', []);
  for (const rev of unlinked.plan.sessions.filter(x => x.spacedReviewOf === 'b')) {
    assert.equal('sourceUrl' in rev, false);
  }
});
