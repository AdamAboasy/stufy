#!/bin/sh
set -e
REPO="${1:-.}"
OUT=$(mktemp -d)
npx tsc "$REPO/src/lib/questions.ts" --outDir "$OUT" --module es2022 --target es2022 --moduleResolution bundler --skipLibCheck
cat > "$OUT/audit.mjs" <<'JS'
import fs from 'fs'; import path from 'path';
const qmod = await import(process.argv[3]);
const normalizeAnswer = qmod.normalizeAnswer;
const dir = path.join(process.argv[2], 'src/data/questions');
let banks = 0, issues = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const b = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const negBlank = [], coll = [], empty = [];
  for (const q of b.questions || []) {
    if (q.format === 'blank' && /[-−–]/.test(String(q.answer ?? ''))) negBlank.push(q.id);
    const seen = new Map();
    for (const o of q.options || []) {
      const k = normalizeAnswer(o);
      if (k === '') empty.push([q.id, o]);
      if (seen.has(k)) coll.push([q.id, seen.get(k), o]); else seen.set(k, o);
    }
  }
  banks++;
  if (negBlank.length || coll.length || empty.length) {
    issues++;
    console.log(`${f} | neg-blank ${negBlank.length} ${JSON.stringify(negBlank.slice(0,5))} | collide ${coll.length} | empty-opt ${empty.length}`);
  }
}
console.log(`checked ${banks} banks, ${issues} with issues`);
JS
node "$OUT/audit.mjs" "$REPO" "$OUT/questions.js"
