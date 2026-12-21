import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GOVERNORATES,
  PRAYER_ORDER,
  breakSuggestion,
  cairoOffsetMinutes,
  formatPrayerTime,
  governorateById,
  nextPrayer,
  parsePrayerSettings,
  prayerSettingsKey,
  prayerTimesForDate
} from '../src/lib/prayerTimes.ts';

const cairo = GOVERNORATES[0];

/** لحظة بتوقيت القاهرة في يوم شتوي (UTC+2) */
const winterAt = (date: string, hour: number, minute = 0): Date => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour - 2, minute));
};

test('known Cairo winter date is within a few minutes', () => {
  // مواقيت معروفة للقاهرة 2026-12-21 بالهيئة المصرية تقريبًا:
  // فجر 5:14، شروق 6:47، ظهر 11:54، عصر 14:41، مغرب 17:00، عشاء 18:23
  const day = prayerTimesForDate('2026-12-21', cairo)!;
  const known = { fajr: 314, sunrise: 407, dhuhr: 714, asr: 881, maghrib: 1020, isha: 1103 };
  for (const name of PRAYER_ORDER) {
    assert.ok(
      Math.abs(day.minutes[name] - known[name]) <= 3,
      `${name}: got ${day.minutes[name]}, known about ${known[name]}`
    );
  }
});

test('known Cairo summer date with DST is within a few minutes', () => {
  // 2025-06-21 بتوقيت صيفي تقريبًا: 4:10، 5:54، 13:00، 16:34، 20:01، 21:34
  const day = prayerTimesForDate('2025-06-21', cairo)!;
  const known = { fajr: 250, sunrise: 354, dhuhr: 780, asr: 994, maghrib: 1201, isha: 1294 };
  for (const name of PRAYER_ORDER) {
    assert.ok(
      Math.abs(day.minutes[name] - known[name]) <= 4,
      `${name}: got ${day.minutes[name]}, known about ${known[name]}`
    );
  }
});

test('times are ordered through the day in every governorate', () => {
  for (const governorate of GOVERNORATES) {
    for (const date of ['2026-01-15', '2026-04-24', '2026-07-15', '2026-10-30']) {
      const day = prayerTimesForDate(date, governorate)!;
      for (let i = 1; i < PRAYER_ORDER.length; i++) {
        assert.ok(
          day.minutes[PRAYER_ORDER[i]] > day.minutes[PRAYER_ORDER[i - 1]],
          `${governorate.id} ${date} ${PRAYER_ORDER[i]}`
        );
      }
    }
  }
});

test('DST transition days shift wall times by about an hour', () => {
  assert.equal(cairoOffsetMinutes('2026-04-23'), 120);
  assert.equal(cairoOffsetMinutes('2026-04-24'), 180);
  assert.equal(cairoOffsetMinutes('2026-10-29'), 180);
  assert.equal(cairoOffsetMinutes('2026-10-30'), 120);
  const beforeStart = prayerTimesForDate('2026-04-23', cairo)!;
  const dstStart = prayerTimesForDate('2026-04-24', cairo)!;
  assert.ok(dstStart.minutes.dhuhr - beforeStart.minutes.dhuhr >= 55);
  assert.ok(dstStart.minutes.dhuhr - beforeStart.minutes.dhuhr <= 65);
  const beforeEnd = prayerTimesForDate('2026-10-29', cairo)!;
  const dstEnd = prayerTimesForDate('2026-10-30', cairo)!;
  assert.ok(beforeEnd.minutes.dhuhr - dstEnd.minutes.dhuhr >= 55);
  assert.ok(beforeEnd.minutes.dhuhr - dstEnd.minutes.dhuhr <= 65);
});

test('governorates differ and presets cover the requested list', () => {
  assert.deepEqual(
    GOVERNORATES.map(g => g.id),
    ['cairo', 'alexandria', 'giza', 'mansoura', 'tanta', 'assiut', 'luxor', 'aswan', 'port-said', 'ismailia']
  );
  const alexandria = prayerTimesForDate('2026-12-21', governorateById('alexandria'))!;
  const aswan = prayerTimesForDate('2026-12-21', governorateById('aswan'))!;
  const cairoDay = prayerTimesForDate('2026-12-21', cairo)!;
  // إسكندرية غرب القاهرة ففجرها متأخر، وأسوان جنوب شرق ففجرها بدري
  assert.ok(alexandria.minutes.fajr > cairoDay.minutes.fajr);
  assert.ok(aswan.minutes.fajr < cairoDay.minutes.fajr);
  assert.notEqual(alexandria.minutes.maghrib, aswan.minutes.maghrib);
  assert.equal(governorateById('nowhere').id, 'cairo');
  assert.equal(governorateById(undefined).id, 'cairo');
});

test('malformed dates and coordinates return null', () => {
  for (const bad of ['', '21-12-2026', '2026-13-01', '2026-02-30', '2026-12-21T00:00:00Z', 'x']) {
    assert.equal(prayerTimesForDate(bad, cairo), null, bad);
    assert.equal(cairoOffsetMinutes(bad), null, bad);
  }
  for (const bad of [
    { latitude: Number.NaN, longitude: 31 },
    { latitude: 91, longitude: 31 },
    { latitude: 30, longitude: 181 },
    { latitude: Number.POSITIVE_INFINITY, longitude: 31 }
  ]) {
    assert.equal(prayerTimesForDate('2026-12-21', bad), null);
    assert.equal(nextPrayer(winterAt('2026-12-21', 10), bad), null);
  }
  assert.equal(nextPrayer(new Date('not a date'), cairo), null);
});

test('next prayer walks the day and rolls to tomorrow fajr after isha', () => {
  assert.equal(nextPrayer(winterAt('2026-12-21', 4), cairo)!.name, 'fajr');
  // الشروق مش صلاة: بعد الفجر الصلاة الجاية الظهر
  assert.equal(nextPrayer(winterAt('2026-12-21', 6), cairo)!.name, 'dhuhr');
  assert.equal(nextPrayer(winterAt('2026-12-21', 12), cairo)!.name, 'asr');
  assert.equal(nextPrayer(winterAt('2026-12-21', 15), cairo)!.name, 'maghrib');
  assert.equal(nextPrayer(winterAt('2026-12-21', 17, 30), cairo)!.name, 'isha');
  const rolled = nextPrayer(winterAt('2026-12-21', 20), cairo)!;
  assert.equal(rolled.name, 'fajr');
  assert.equal(rolled.isTomorrow, true);
  assert.equal(rolled.date, '2026-12-22');
  assert.ok(rolled.minutesUntil > 0);
  // قبل نص الليل وبعده نفس فجر بكرة
  const afterMidnight = nextPrayer(winterAt('2026-12-22', 1), cairo)!;
  assert.equal(afterMidnight.name, 'fajr');
  assert.equal(afterMidnight.isTomorrow, false);
  assert.equal(afterMidnight.at.getTime(), rolled.at.getTime());
});

test('break suggestion aligns focus and break without interrupting', () => {
  // الظهر حوالي 11:53، فالساعة 11:20 الصلاة جوّه شريحة 50 دقيقة
  const shorten = breakSuggestion(winterAt('2026-12-21', 11, 20), cairo, 50, 10)!;
  assert.equal(shorten.kind, 'shorten-focus');
  assert.ok(shorten.suggestedFocusMinutes! >= 5);
  assert.ok(shorten.suggestedFocusMinutes! < 50);
  // 11:45 الصلاة قربت
  assert.equal(breakSuggestion(winterAt('2026-12-21', 11, 45), cairo, 50, 10)!.kind, 'prayer-soon');
  // 10:55 تركيز 50 وراحة 10 بيوصلوا لحوالي الظهر
  const aligns = breakSuggestion(winterAt('2026-12-21', 10, 55), cairo, 50, 10)!;
  assert.equal(aligns.kind, 'break-aligns');
  assert.ok(aligns.suggestedBreakMinutes! >= 10);
  // الصبح بدري مفيش تعارض
  assert.equal(breakSuggestion(winterAt('2026-12-21', 8), cairo, 25, 5)!.kind, 'no-conflict');
  assert.equal(breakSuggestion(winterAt('2026-12-21', 8), cairo, 0, 5), null);
  assert.equal(breakSuggestion(winterAt('2026-12-21', 8), cairo, Number.NaN, 5), null);
});

test('settings are opt-in, local per student, and malformed data is safe', () => {
  assert.deepEqual(parsePrayerSettings(null), { enabled: false, governorateId: 'cairo' });
  assert.deepEqual(parsePrayerSettings('not json'), { enabled: false, governorateId: 'cairo' });
  assert.deepEqual(parsePrayerSettings('{"enabled":"yes","governorateId":"mars"}'), {
    enabled: false,
    governorateId: 'cairo'
  });
  assert.deepEqual(parsePrayerSettings('{"enabled":true,"governorateId":"luxor"}'), {
    enabled: true,
    governorateId: 'luxor'
  });
  assert.equal(prayerSettingsKey('student-1'), 'ssp_prayer_breaks_v1:student-1');
  assert.notEqual(prayerSettingsKey('a:b'), prayerSettingsKey('a'));
  assert.equal(prayerSettingsKey(''), null);
  assert.equal(prayerSettingsKey(undefined), null);
});

test('formatting is Cairo wall time in both languages', () => {
  const day = prayerTimesForDate('2026-12-21', cairo)!;
  assert.match(formatPrayerTime(day.times.fajr, false), /^5:1[34] AM$/);
  assert.match(formatPrayerTime(day.times.maghrib, false), /^4:59 PM$|^5:00 PM$/);
  assert.ok(formatPrayerTime(day.times.fajr, true).endsWith('ص'));
  assert.ok(formatPrayerTime(day.times.isha, true).endsWith('م'));
  assert.equal(formatPrayerTime(new Date('bad'), true), '');
});

test('UI is opt-in, approximate, local, and never interrupts', () => {
  const ui = readFileSync(new URL('../src/components/student/PrayerBreaks.tsx', import.meta.url), 'utf8');
  const focus = readFileSync(new URL('../src/components/student/FocusCard.tsx', import.meta.url), 'utf8');
  assert.ok(focus.includes('<PrayerBreaks'));
  assert.ok(ui.includes('aria-pressed={settings.enabled}'));
  assert.ok(ui.includes('تقريبية'));
  assert.ok(ui.includes('مش مرجع للصلاة'));
  assert.ok(ui.includes('من غير إذن موقع'));
  assert.ok(ui.includes('المؤقت مش هيقف لوحده'));
  assert.ok(ui.includes('مش قادرين نحسب المواقيت'));
  assert.ok(!ui.includes('geolocation'));
  assert.ok(!ui.includes('fetch('));
  assert.ok(!ui.includes('Notification'));
  assert.ok(!ui.includes('—'));
});
