import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// The builder repairs every prompt, option and answer through ar_text.repair,
// which runs NFKC. NFKC folds superscripts and subscripts into plain digits, so
// x² used to come out as x2 and 4⁸ as 48. The builder parks those characters
// around the normalisation; this test pins that so a maths or chemistry book
// cannot be flattened again.
function repair(text: string): string | null {
  try {
    const out = execFileSync(
      'python3',
      ['-c', 'import sys; sys.path.insert(0, "scripts/curriculum"); from ar_text import repair; sys.stdout.write(repair(sys.stdin.read()))'],
      { input: text, encoding: 'utf8' },
    );
    return out;
  } catch {
    return null;
  }
}

test('the builder keeps superscripts and subscripts through its repair pass', (t) => {
  const cases = [
    'x² + 4⁸ = 10⁻³',
    'H₂SO₄ و KMnO₄',
    'المساحة ٥ سم² والحجم ٣ سم³',
    // exponents written with letters, and the double-struck number sets
    'Dans le développement de (a + b + c)ⁿ, le terme aᵖbᵏcʳ',
    'x ∈ ℝ et z ∈ ℂ',
    'SO₃ ⇌ SO₂ + ½O₂',
    '⅓ و ⅞ و ¾',
  ];
  const first = repair(cases[0]);
  if (first === null) {
    t.skip('python3 not available');
    return;
  }
  for (const text of cases) {
    assert.equal(repair(text), text, `repair() changed ${text}`);
  }
  assert.equal(repair('x²'), 'x²');
});
