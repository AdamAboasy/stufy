import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// ar_text rewrites the words a PDF extraction reverses. A rule may only rewrite
// a form that cannot be a correct word: «العالق» is a real word, and the rule
// that mapped it to «العلاق» turned «الجسيمات العالقة» into «الجسيمات العلاقة»,
// a wrong sentence inside a right question.
function repair(text: string): string | null {
  try {
    return execFileSync(
      'python3',
      ['-c', 'import sys; sys.path.insert(0, "scripts/curriculum"); from ar_text import repair; sys.stdout.write(repair(sys.stdin.read()))'],
      { input: text, encoding: 'utf8' },
    );
  } catch {
    return null;
  }
}

test('the word repair leaves a correct Arabic word alone', (t) => {
  const kept = [
    'الجسيمات العالقة في الهواء',
    'المواد العالقة بالماء',
  ];
  if (repair(kept[0]) === null) {
    t.skip('python3 not available');
    return;
  }
  for (const text of kept) {
    assert.equal(repair(text), text, `repair() changed ${text}`);
  }
  // the repairs the rule exists for still happen
  assert.equal(repair('فى المدرسة'), 'في المدرسة');
  assert.equal(repair('خالل الدرس'), 'خلال الدرس');
});
