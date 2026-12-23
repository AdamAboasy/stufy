import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuestionText, numericSignature, findDuplicates } from '../src/lib/questionDedup.ts';

test('التطبيع بيشيل التشكيل والتطويل والهمزات والمسافات', () => {
  assert.equal(normalizeQuestionText('  المَاءُ  فِي   الإناءْ  '), normalizeQuestionText('الماء في الاناء'));
  assert.equal(normalizeQuestionText('المـاء'), normalizeQuestionText('الماء'));
  assert.equal(normalizeQuestionText('أحمد'), normalizeQuestionText('احمد'));
});

test('الأرقام العربية والهندية بتتوحّد', () => {
  assert.equal(numericSignature('٣ و 5'), numericSignature('3 و ٥'));
});

test('نص متطابق بعد التطبيع بيترفض', () => {
  const { kept, dropped } = findDuplicates([
    { id: 'a', prompt: 'ما هي وحدة قياس القوة؟' },
    { id: 'b', prompt: 'ما هي وحدة قياس القوة ؟' }
  ]);
  assert.deepEqual(kept, ['a']);
  assert.equal(dropped[0].reason, 'exact');
});

test('تشابه شبه تام (٠٫٩٥+) بيترفض', () => {
  const { dropped } = findDuplicates([
    { id: 'a', prompt: 'احسب شدة التيار المار في مقاومة 5 أوم عندما يكون فرق الجهد 20 فولت' },
    { id: 'b', prompt: 'احسب شدة التيار المار في مقاومة 5 أوم عندما يكون فرق الجهد 20 فولت؟' }
  ]);
  assert.equal(dropped.length, 1);
});

test('نفس الفكرة بصياغة تانية مسموحة (قرار آدم)', () => {
  const { dropped } = findDuplicates([
    { id: 'a', prompt: 'جسم كتلته 4 كجم يتحرك بسرعة 6 م/ث احسب طاقة حركته' },
    { id: 'b', prompt: 'احسب الطاقة الحركية لجسم كتلته 4 كجم وسرعته 6 م/ث' }
  ]);
  assert.equal(dropped.length, 0);
});

test('سؤالين مختلفين فعلًا بيفضلوا', () => {
  const { dropped } = findDuplicates([
    { id: 'a', prompt: 'ما هي وحدة قياس القوة؟' },
    { id: 'b', prompt: 'اذكر ثلاث صور للطاقة المتجددة في مصر' }
  ]);
  assert.equal(dropped.length, 0);
});
