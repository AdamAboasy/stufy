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
const MINUS = /[-\u2212\u2013]/;
const STARTS = /^[([{]\s*[-\u2212\u2013]\s*\d|^[-\u2212\u2013]\s*[0-9A-Za-z\u0621-\u064a]/;
const WORDHY = /(?<=[A-Za-z\u0621-\u064a])\s*[-\u2212\u2013]\s*(?=[A-Za-z\u0621-\u064a])/;
let banks=0, negA=0, negB=0, negC=0, coll=0, emptyMcq=0, emptyBlankArtifact=0;
const per={};
for (const f of fs.readdirSync(dir).filter(f=>f.endsWith('.json')).sort()) {
  const b=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  let a=0,bb=0,c=0,co=0,em=0,ea=0;
  for (const q of b.questions||[]) {
    const ans=String(q.answer??'');
    if (q.format==='blank' && MINUS.test(ans)) {
      const t=ans.trim();
      if (STARTS.test(t)) a++;
      else if (WORDHY.test(t)) c++;
      else bb++;
    }
    const seen=new Map();
    for (const o of q.options||[]) {
      const k=normalizeAnswer(o);
      if (k==='') { if (q.format==='blank') ea++; else em++; }
      if (seen.has(k)) co++; else seen.set(k,o);
    }
  }
  banks++; negA+=a; negB+=bb; negC+=c; coll+=co; emptyMcq+=em; emptyBlankArtifact+=ea;
  if (a+bb+co+em) per[f]={negStarts:a, negInside:bb, negHyphenWord:c, collide:co, emptyMcq:em};
}
console.log(JSON.stringify({banks, negStarts:negA, negInside:negB, negHyphenWord:negC, collide:coll, emptyMcq, emptyBlankArtifact, per},null,1));
JS
node "$OUT/audit.mjs" "$REPO" "$OUT/questions.js"
