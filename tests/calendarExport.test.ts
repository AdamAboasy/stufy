import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarExport, calendarFileName, escapeIcsText, foldIcsLine,
  MAX_CALENDAR_EVENTS, parseStartTime
} from '../src/lib/calendarExport.ts';
import type { StudySession } from '../src/types/index.ts';

// 2026-12-21 اثنين. كل الاختبارات بتمرر today وnow عشان الناتج ثابت
const TODAY = '2026-12-21';
const NOW = new Date('2026-12-21T07:00:00Z');

const s = (
  id: string, date: string,
  extra: Partial<StudySession> = {}
): StudySession => ({
  id, dayIndex: 0, date, chapterTitle: 'Chapter', chapterTitleAr: 'الباب',
  pageFrom: 0, pageTo: 0, durationMinutes: 40, kind: 'study', roundNumber: 0,
  title: `Lesson ${id}`, titleAr: `درس ${id}`, isCompleted: false,
  subjectNameAr: 'الفيزياء', ...extra
});

/** فك طيّ الأسطر عشان نقرا الخصائص المنطقية زي ما تطبيق التقويم بيشوفها */
const logicalLines = (ics: string): string[] =>
  ics.replace(/\r\n /g, '').split('\r\n').filter(Boolean);

const prop = (ics: string, name: string): string[] =>
  logicalLines(ics)
    .filter(l => l.startsWith(`${name}:`) || l.startsWith(`${name};`))
    .map(l => l.slice(l.indexOf(':') + 1));

test('all-day export: DATE events, Arabic summary, alarm, exam day, CRLF', () => {
  const r = buildCalendarExport(
    [s('a', '2026-12-22', {
      titleAr: 'قوانين نيوتن', pageFrom: 10, pageTo: 14,
      sourceUrl: 'https://youtu.be/abcdefghijk'
    })],
    {
      today: TODAY, now: NOW, range: 'month', mode: 'all-day',
      reminderMinutesBefore: 300, examDate: '2026-12-31', planId: 'plan-1'
    }
  );
  assert.equal(r.sessionCount, 1);
  assert.equal(r.eventCount, 2);
  assert.equal(r.examIncluded, true);
  assert.equal(r.isEmpty, false);
  // CRLF في كل سطر وآخر الملف، ومفيش LF لوحده
  assert.ok(r.ics.endsWith('\r\n'));
  assert.equal(r.ics.replace(/\r\n/g, '').includes('\n'), false);
  const lines = logicalLines(r.ics);
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines[lines.length - 1], 'END:VCALENDAR');
  assert.ok(lines.includes('VERSION:2.0'));
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20261222'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20261223'));
  // الامتحان آخر يوم في السنة: اليوم اللي بعده أول السنة الجديدة
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20261231'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20270101'));
  assert.deepEqual(prop(r.ics, 'SUMMARY'), ['الفيزياء: قوانين نيوتن', 'يوم الامتحان']);
  assert.deepEqual(prop(r.ics, 'DTSTAMP'), ['20261221T070000Z', '20261221T070000Z']);
  // تنبيه الجلسة الليلة اللي قبلها ٧ (٥ ساعات قبل منتصف الليل)، والامتحان قبلها بيوم
  assert.deepEqual(prop(r.ics, 'TRIGGER'), ['-PT5H', '-P1D']);
  const description = prop(r.ics, 'DESCRIPTION')[0];
  assert.match(description, /نوع الجلسة: مذاكرة/);
  assert.match(description, /المدة: 40 دقيقة/);
  assert.match(description, /الصفحات: من 10 لـ14/);
  assert.match(description, /مصدر الدرس: https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk/);
  assert.deepEqual(prop(r.ics, 'URL'), ['https://www.youtube.com/watch?v=abcdefghijk']);
  assert.match(prop(r.ics, 'DESCRIPTION')[2], /كان فاضل على الامتحان 10 يوم/);
});

test('timed export: floating start time, same-day sessions stack with a gap', () => {
  const r = buildCalendarExport(
    [
      s('b', '2026-12-22', { durationMinutes: 25, kind: 'revision' }),
      s('a', '2026-12-21', { durationMinutes: 40 }),
      s('c', '2026-12-21', { durationMinutes: 30 })
    ],
    { today: TODAY, now: NOW, mode: 'timed', startTime: '16:00', reminderMinutesBefore: 60 }
  );
  // مرتبة بالتاريخ، وجوّه اليوم ترتيب الخطة: a وبعدها c في 21، وb في 22
  assert.deepEqual(prop(r.ics, 'DTSTART'), [
    '20261221T160000', '20261221T165000', '20261222T160000'
  ]);
  assert.deepEqual(prop(r.ics, 'DTEND'), [
    '20261221T164000', '20261221T172000', '20261222T162500'
  ]);
  assert.deepEqual(prop(r.ics, 'TRIGGER'), ['-PT1H', '-PT1H', '-PT1H']);
  assert.ok(logicalLines(r.ics).includes('TRANSP:OPAQUE'));
});

test('timezone decision: timed events float in phone time, DTSTAMP is UTC', () => {
  const timed = buildCalendarExport([s('a', TODAY)], {
    today: TODAY, now: NOW, mode: 'timed', startTime: '09:30'
  });
  const dtstart = prop(timed.ics, 'DTSTART')[0];
  // عائم: من غير Z ومن غير TZID، فالساعة بتفضل ٩:٣٠ بتوقيت الموبايل
  assert.equal(dtstart, '20261221T093000');
  assert.equal(timed.ics.includes('TZID'), false);
  assert.match(prop(timed.ics, 'DTSTAMP')[0], /Z$/);
  const allDay = buildCalendarExport([s('a', TODAY)], { today: TODAY, now: NOW });
  assert.ok(logicalLines(allDay.ics).includes('DTSTART;VALUE=DATE:20261221'));
  // ساعة بداية بايظة بترجع للافتراضية المعلنة بدل ما تبوّظ الملف
  const bad = buildCalendarExport([s('a', TODAY)], {
    today: TODAY, now: NOW, mode: 'timed', startTime: '25:99'
  });
  assert.equal(bad.startTime, '16:00');
  assert.equal(parseStartTime('23:59'), 1439);
  assert.equal(parseStartTime('24:00'), null);
  assert.equal(parseStartTime('4pm'), null);
  assert.equal(parseStartTime(undefined), null);
});

test('timed session crossing midnight ends on the next date', () => {
  const r = buildCalendarExport(
    [s('late', '2026-12-31', { durationMinutes: 60 })],
    { today: TODAY, now: NOW, range: 'all', mode: 'timed', startTime: '23:30' }
  );
  assert.deepEqual(prop(r.ics, 'DTSTART'), ['20261231T233000']);
  assert.deepEqual(prop(r.ics, 'DTEND'), ['20270101T003000']);
});

test('ranges: week 7 days, month 30, all 60, boundaries inclusive', () => {
  const sessions = [
    s('d0', '2026-12-21'), s('d6', '2026-12-27'), s('d7', '2026-12-28'),
    s('d29', '2027-01-19'), s('d30', '2027-01-20'),
    s('d59', '2027-02-18'), s('d60', '2027-02-19')
  ];
  const count = (range: 'week' | 'month' | 'all') =>
    buildCalendarExport(sessions, { today: TODAY, now: NOW, range });
  assert.equal(count('week').sessionCount, 2);
  assert.equal(count('week').rangeEnd, '2026-12-27');
  assert.equal(count('month').sessionCount, 4);
  assert.equal(count('month').rangeEnd, '2027-01-19');
  assert.equal(count('all').sessionCount, 6);
  assert.equal(count('all').rangeEnd, '2027-02-18');
});

test('cap: 200 events per file including the exam, overflow counted', () => {
  const many = Array.from({ length: 250 }, (_, i) =>
    s(`s${i}`, `2026-12-${String(21 + Math.floor(i / 30)).padStart(2, '0')}`)
  );
  const withExam = buildCalendarExport(many, {
    today: TODAY, now: NOW, range: 'all', examDate: '2027-06-01'
  });
  assert.equal(withExam.eventCount, MAX_CALENDAR_EVENTS);
  assert.equal(withExam.sessionCount, MAX_CALENDAR_EVENTS - 1);
  assert.equal(withExam.truncatedSessions, 250 - (MAX_CALENDAR_EVENTS - 1));
  const noExam = buildCalendarExport(many, { today: TODAY, now: NOW, range: 'all' });
  assert.equal(noExam.sessionCount, MAX_CALENDAR_EVENTS);
  assert.equal(noExam.truncatedSessions, 50);
});

test('escaping: commas, semicolons, backslash and newlines cannot inject events', () => {
  const evil = 'درس, مهم; جدًا \\ خطير\nBEGIN:VEVENT\r\nSUMMARY:مزيف';
  const r = buildCalendarExport([s('a', TODAY, { titleAr: evil })], {
    today: TODAY, now: NOW
  });
  assert.equal(logicalLines(r.ics).filter(l => l === 'BEGIN:VEVENT').length, 1);
  const summary = prop(r.ics, 'SUMMARY')[0];
  assert.match(summary, /درس\\, مهم\\; جدًا \\\\ خطير\\nBEGIN:VEVENT\\nSUMMARY:مزيف/);
  assert.equal(escapeIcsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  assert.equal(escapeIcsText('x\u0007y'), 'xy');
  assert.equal(escapeIcsText(null), '');
});

test('folding: physical lines stay within 75 UTF-8 bytes, Arabic intact', () => {
  const longTitle = 'مراجعة شاملة على قوانين الحركة والطاقة والشغل في الفيزياء الحديثة والكلاسيكية مع حل مسائل امتحانات سابقة كاملة';
  const r = buildCalendarExport([s('a', TODAY, { titleAr: longTitle })], {
    today: TODAY, now: NOW
  });
  const encoder = new TextEncoder();
  for (const physical of r.ics.split('\r\n')) {
    assert.ok(encoder.encode(physical).length <= 75, physical);
  }
  assert.ok(r.ics.includes('\r\n '));
  assert.equal(prop(r.ics, 'SUMMARY')[0], `الفيزياء: ${longTitle}`);
  assert.equal(r.ics.includes('\uFFFD'), false);
  assert.deepEqual(foldIcsLine('SUMMARY:قصير'), ['SUMMARY:قصير']);
  // حرف رباعي البايتات (إيموجي) ما بيتقسمش بين سطرين
  const folded = foldIcsLine(`X:${'😀'.repeat(40)}`);
  assert.equal(folded.join('').replace(/ /g, ''), `X:${'😀'.repeat(40)}`.replace(/ /g, ''));
  for (const physical of folded) assert.ok(encoder.encode(physical).length <= 75);
});

test('malformed data: bad dates, duplicates, done/past, bad duration and source', () => {
  const sessions = [
    s('ok', '2026-12-22', { durationMinutes: Number.NaN, sourceUrl: 'javascript:alert(1)' }),
    s('ok', '2026-12-23'), // id مكرر
    s('bad-date', '2026-02-31'),
    s('garbage', 'مش تاريخ'),
    s('done', '2026-12-22', { isCompleted: true }),
    s('past', '2026-12-20'),
    null as unknown as StudySession
  ];
  const r = buildCalendarExport(sessions, { today: TODAY, now: NOW });
  assert.equal(r.sessionCount, 1);
  assert.equal(r.skippedInvalid, 4);
  assert.equal(r.skippedPastOrDone, 2);
  // مدة بايظة بتبقى ٣٠ دقيقة في الوصف، ورابط javascript ما بيدخلش
  assert.match(prop(r.ics, 'DESCRIPTION')[0], /المدة: 30 دقيقة/);
  assert.equal(r.ics.includes('javascript:'), false);
  assert.deepEqual(prop(r.ics, 'URL'), []);
  // مدة ضخمة بتتقص على ١٢ ساعة في وضع الساعة
  const huge = buildCalendarExport(
    [s('h', TODAY, { durationMinutes: 100000 })],
    { today: TODAY, now: NOW, mode: 'timed', startTime: '08:00' }
  );
  assert.deepEqual(prop(huge.ics, 'DTEND'), ['20261221T200000']);
});

test('UID is stable across exports and date changes, unique per plan', () => {
  const opts = { today: TODAY, now: NOW, planId: 'plan-1', examDate: '2027-01-10' };
  const first = buildCalendarExport([s('a', '2026-12-22')], opts);
  const again = buildCalendarExport([s('a', '2026-12-22')], opts);
  const moved = buildCalendarExport([s('a', '2026-12-25')], opts);
  const otherPlan = buildCalendarExport([s('a', '2026-12-22')], { ...opts, planId: 'plan-2' });
  assert.deepEqual(prop(first.ics, 'UID'), prop(again.ics, 'UID'));
  // الجلسة اتأجلت والامتحان اتغيّر: نفس UID عشان التقويم يحدّث مش يكرر
  assert.deepEqual(prop(first.ics, 'UID'), prop(moved.ics, 'UID'));
  assert.notDeepEqual(prop(first.ics, 'UID'), prop(otherPlan.ics, 'UID'));
  for (const uid of prop(first.ics, 'UID')) {
    assert.match(uid, /^ssp-[0-9a-f]{16}@smart-study-planner$/);
  }
});

test('reminders: optional, variants, and exam respects no-reminder', () => {
  const base = { today: TODAY, now: NOW, examDate: '2027-01-10' };
  const none = buildCalendarExport([s('a', TODAY)], { ...base, reminderMinutesBefore: null });
  assert.equal(none.ics.includes('VALARM'), false);
  const invalid = buildCalendarExport([s('a', TODAY)], { ...base, reminderMinutesBefore: -5 });
  assert.equal(invalid.ics.includes('VALARM'), false);
  const quarter = buildCalendarExport([s('a', TODAY)], { ...base, reminderMinutesBefore: 15 });
  assert.deepEqual(prop(quarter.ics, 'TRIGGER'), ['-PT15M', '-P1D']);
  const ninety = buildCalendarExport([s('a', TODAY)], { ...base, reminderMinutesBefore: 90 });
  assert.deepEqual(prop(ninety.ics, 'TRIGGER'), ['-PT1H30M', '-P1D']);
  const atStart = buildCalendarExport([s('a', TODAY)], { ...base, reminderMinutesBefore: 0 });
  assert.deepEqual(prop(atStart.ics, 'TRIGGER'), ['PT0S', '-P1D']);
});

test('empty and exam-only exports stay valid calendars', () => {
  const empty = buildCalendarExport([], { today: TODAY, now: NOW });
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.eventCount, 0);
  assert.equal(empty.ics.includes('VEVENT'), false);
  assert.ok(empty.ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(empty.ics.endsWith('END:VCALENDAR\r\n'));
  const examOnly = buildCalendarExport([], {
    today: TODAY, now: NOW, examDate: TODAY, defaultSubjectAr: 'الكيمياء'
  });
  assert.equal(examOnly.isEmpty, false);
  assert.equal(examOnly.sessionCount, 0);
  assert.deepEqual(prop(examOnly.ics, 'SUMMARY'), ['يوم الامتحان: الكيمياء']);
  assert.match(prop(examOnly.ics, 'DESCRIPTION')[0], /الامتحان النهارده/);
  const pastExam = buildCalendarExport([], {
    today: TODAY, now: NOW, examDate: '2026-12-01'
  });
  assert.equal(pastExam.examIncluded, false);
  assert.equal(calendarFileName(TODAY), 'ssp-study-plan-2026-12-21.ics');
  assert.equal(calendarFileName('بايظ'), 'ssp-study-plan-calendar.ics');
});

test('no scores anywhere, and English summaries when the UI is English', () => {
  const withScore = {
    ...s('a', TODAY), score: 'SECRET_SCORE_97', correct: 3
  } as StudySession;
  const r = buildCalendarExport([withScore], { today: TODAY, now: NOW });
  assert.equal(r.ics.includes('SECRET_SCORE_97'), false);
  assert.equal(/درجة|score/i.test(r.ics), false);
  const en = buildCalendarExport(
    [s('a', TODAY, { kind: 'mock', title: 'Full mock exam' })],
    { today: TODAY, now: NOW, isArabic: false, examDate: '2027-01-10', examLabelEn: 'Physics' }
  );
  assert.deepEqual(prop(en.ics, 'SUMMARY'), ['Full mock exam', 'Exam day: Physics']);
  assert.match(prop(en.ics, 'DESCRIPTION')[0], /Session type: Mock exam/);
});
