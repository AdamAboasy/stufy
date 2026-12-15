#!/usr/bin/env python3
"""فحص جودة بنك سؤال ورا سؤال: تكرار، إجابة ناقصة، صفحة بره مدى الدرس، صيغة ناقصة.

الاستخدام:
    python3 scripts/curriculum/quality_audit.py src/data/questions/<bank>.json [...]
    python3 scripts/curriculum/quality_audit.py            # كل البنوك

بيرجّع كود خروج 1 لو فيه مشكلة (عشان ينفع بوابة قبل الدمج).
"""
import json, glob, os, re, sys, collections

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def norm(s):
    s = (s or '')
    s = re.sub(r'[\u064B-\u0652\u0670\u0640]', '', s)      # تشكيل وتطويل
    s = re.sub(r'[^\w\s]', '', s, flags=re.U)
    return re.sub(r'\s+', ' ', s).strip().lower()


def audit(path):
    bank = json.load(open(path, encoding='utf-8'))
    probs = []
    seen = {}
    for q in bank['questions']:
        qid = q.get('id', '?')
        pr = q.get('prompt') or ''
        ans = (q.get('answer') or '').strip()
        if not ans:
            probs.append(('no-answer', qid, pr[:60]))
        if not pr.strip():
            probs.append(('no-prompt', qid, ''))
        if q.get('format') == 'mcq':
            opts = q.get('options') or []
            if len(opts) < 2:
                probs.append(('mcq-options<2', qid, pr[:60]))
            elif ans and norm(ans) not in [norm(o) for o in opts]:
                probs.append(('mcq-answer-not-in-options', qid, pr[:60]))
        if q.get('format') == 'blank' and '______' not in pr:
            probs.append(('blank-without-gap', qid, pr[:60]))
        k = norm(pr)
        if k:
            if k in seen:
                probs.append(('duplicate-prompt', qid, 'same as ' + seen[k]))
            else:
                seen[k] = qid
    # sourcePage بره مدى الدرس
    rng = {l['lessonId']: (l.get('printedPage'), l.get('pageTo')) for l in bank.get('lessons', [])}
    for q in bank['questions']:
        sp = q.get('sourcePage')
        lid = q.get('lessonId')
        if not isinstance(sp, int):
            probs.append(('no-sourcePage', q.get('id'), (q.get('prompt') or '')[:60]))
            continue
        a, b = rng.get(lid, (None, None))
        if isinstance(a, int) and isinstance(b, int) and not (a <= sp <= b):
            probs.append(('sourcePage-outside-lesson', q.get('id'), 'p%d vs %d-%d' % (sp, a, b)))
    return bank.get('bookKey', os.path.basename(path)), len(bank['questions']), probs


def main(argv):
    paths = argv[1:] or sorted(glob.glob(os.path.join(ROOT, 'src', 'data', 'questions', '*.json')))
    total = 0
    bad_banks = 0
    kinds = collections.Counter()
    for p in paths:
        bk, n, probs = audit(p)
        if probs:
            bad_banks += 1
            total += len(probs)
            for kind, qid, extra in probs:
                kinds[kind] += 1
            print('FAIL %-34s %4d questions  %3d problems' % (bk, n, len(probs)))
            for kind, qid, extra in probs[:6]:
                print('     %-28s %-28s %s' % (kind, qid, extra))
        else:
            print('OK   %-34s %4d questions' % (bk, n))
    print('\n%d banks, %d problems in %d banks' % (len(paths), total, bad_banks))
    for k, v in kinds.most_common():
        print('   %-30s %d' % (k, v))
    return 1 if total else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
