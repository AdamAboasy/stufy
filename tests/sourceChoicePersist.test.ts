import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SOURCE_CHOICE_KEY,
  isSourceChoice,
  readSourceChoice,
  writeSourceChoice,
  type SourceChoiceStorage
} from '../src/lib/questionSource.ts';

/**
 * آدم طلب إن اختيار مصدر السؤال يفضل زي ما الطالب سيبه. المفتاح واحد
 * (`ssp.sourceChoice`)، بيتقرا أول ما شاشة الأسئلة تفتح وبيتكتب عند كل تغيير.
 */

const fakeStorage = (initial?: string) => {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(SOURCE_CHOICE_KEY, initial);
  const store: SourceChoiceStorage = {
    getItem: key => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key, value) => {
      map.set(key, value);
    }
  };
  return { store, map };
};

test('الاختيار بيتحفظ وبيترجع زي ما هو', () => {
  const { store, map } = fakeStorage();
  assert.equal(readSourceChoice(store), 'all', 'أول مرة: الكل');
  writeSourceChoice('external', store);
  assert.equal(map.get(SOURCE_CHOICE_KEY), 'external');
  assert.equal(readSourceChoice(store), 'external');
});

test('قيمة غلط أو محفوظة من نسخة قديمة بترجع «الكل»', () => {
  assert.equal(readSourceChoice(fakeStorage('nonsense').store), 'all');
  assert.equal(readSourceChoice(fakeStorage('').store), 'all');
  assert.equal(isSourceChoice('ministry'), true);
  assert.equal(isSourceChoice('everything'), false);
  assert.equal(isSourceChoice(null), false);
});

test('تخزين مقفول أو غايب ما بيكسرش الشاشة', () => {
  assert.equal(readSourceChoice(null), 'all');
  assert.doesNotThrow(() => writeSourceChoice('ministry', null));
  const throwing: SourceChoiceStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    }
  };
  assert.equal(readSourceChoice(throwing), 'all');
  assert.doesNotThrow(() => writeSourceChoice('ministry', throwing));
});

test('الشاشة بتقرا المفتاح أول ما تفتح وبتكتب عليه عند التغيير', () => {
  const source = readFileSync(new URL('../src/components/student/StudentQuestions.tsx', import.meta.url), 'utf8');
  assert.match(source, /useState<SourceChoice>\(readSourceChoice\)/, 'القراءة وقت الفتح');
  assert.match(source, /writeSourceChoice\(sourceChoice\)/, 'الكتابة عند التغيير');
});
