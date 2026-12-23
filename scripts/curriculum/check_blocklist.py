"""افحص ملفات بنوك جديدة ضد قايمة الأسئلة المشالة قبل الرفع.

الاستخدام:
  python3 scripts/curriculum/check_blocklist.py src/data/questions/*.json
      يطبع كل سؤال في الملفات دي بصمته أو id بتاعه موجود في removed_blocklist.json.
      exit 1 لو فيه أي مطابقة، 0 لو نضيف.

  python3 scripts/curriculum/check_blocklist.py --strip /downloads/new-bank.json
      يشيل السؤال المطابق من الملف ويكتبه في مكانه (وبيعيد حساب perLesson).

  python3 scripts/curriculum/check_blocklist.py --add-from /downloads/x_REVIEW_REMOVED.json
      يضيف الأسئلة المشالة من ملف المراجعة للقايمة.

القاعدة: السؤال المشال بيتمسك ببصمة نصه (sha256 بعد التطبيع، أول 16 حرف) مش بالـid،
عشان لو رجع بـid جديد يتمسك برضه. لو النص مش متاح، البصمة بتفضل None ويتمسك بالـid بس.
"""
import hashlib
import json
import os
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
LIST_PATH = os.path.join(HERE, 'removed_blocklist.json')


def norm(text):
    s = unicodedata.normalize('NFKC', str(text or '')).strip().replace('\u2212', '-')
    return ' '.join(s.split())


def fp(text):
    return hashlib.sha256(norm(text).encode('utf-8')).hexdigest()[:16]


def load_list():
    with open(LIST_PATH, encoding='utf-8') as f:
        return json.load(f)


def save_list(data):
    with open(LIST_PATH, 'w', encoding='utf-8') as f:
        f.write(json.dumps(data, ensure_ascii=False, indent=1) + '\n')


def recalc_per_lesson(bank):
    for entry in bank.get('perLesson') or []:
        lesson = entry.get('lessonId')
        entry['count'] = sum(
            1 for q in bank['questions']
            if q.get('lessonId') == lesson and q.get('format') in ('mcq', 'blank'))


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    data = load_list()
    by_fp = {e['fp']: e for e in data['removed'] if e.get('fp')}
    by_id = {e['id']: e for e in data['removed'] if e.get('id')}

    if argv[0] == '--add-from':
        added = 0
        for path in argv[1:]:
            with open(path, encoding='utf-8') as f:
                payload = json.load(f)
            reason = payload.get('reason') if isinstance(payload, dict) else ''
            items = payload.get('removed') if isinstance(payload, dict) else payload
            for q in items or []:
                entry = {
                    'id': q.get('id'),
                    'fp': fp(q.get('prompt')),
                    'prompt': (q.get('prompt') or '')[:200],
                    'reason': (q.get('reason') or reason or '')[:400],
                    'date': os.environ.get('BLOCKLIST_DATE', ''),
                    'source': os.path.basename(path),
                }
                if any(e.get('fp') == entry['fp'] for e in data['removed']):
                    continue
                data['removed'].append(entry)
                added += 1
        save_list(data)
        print(f'added {added} entries, total {len(data["removed"])}')
        return 0

    strip = '--strip' in argv
    paths = [p for p in argv if not p.startswith('--')]
    total = 0
    for path in paths:
        with open(path, encoding='utf-8') as f:
            bank = json.load(f)
        hits = []
        for q in bank.get('questions') or []:
            entry = by_fp.get(fp(q.get('prompt'))) or by_id.get(q.get('id'))
            if entry:
                hits.append((q, entry))
        if not hits:
            print(f'OK      {path}')
            continue
        total += len(hits)
        print(f'BLOCKED {path}  ({len(hits)} questions on the removed list)')
        for q, entry in hits:
            print(f'   {q.get("id")}  reason: {(entry.get("reason") or "")[:100]}')
        if strip:
            blocked_ids = {id(q) for q, _ in hits}
            bank['questions'] = [q for q in bank['questions'] if id(q) not in blocked_ids]
            recalc_per_lesson(bank)
            with open(path, 'w', encoding='utf-8') as f:
                f.write(json.dumps(bank, ensure_ascii=False, indent=1) + '\n')
            print(f'   stripped -> {len(bank["questions"])} questions left')
    return 1 if total else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
