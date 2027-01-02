import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MANIFEST_URL,
  PACK_CACHE_NAME,
  PACK_DOWNLOAD_HEADER,
  PACK_OWNER_HEADER,
  addDaysIso,
  buildOfflinePack,
  capBankQuestions,
  cachedPackUrls,
  deletePackUrls,
  downloadOfflinePack,
  extractBankImageUrls,
  formatBytes,
  freeStorageBytes,
  isIsoDate,
  packExceedsFreeStorage,
  packRecordKey,
  parsePackRecord,
  type PackCacheLike,
  type PackCacheStorageLike,
  type PackFetch,
  type PackResponseLike
} from '../src/lib/offlinePacks.ts';
import type { BankMeta, LessonRow } from '../src/lib/questionIndex.ts';
import type { MistakeEntry, QuizResult, StudySession } from '../src/types/index.ts';

const lesson = (
  slug: string,
  title: string,
  from: number,
  to: number,
  graded = 10
): LessonRow => [slug, title, from, to, graded, 2, 0, graded];

const meta = (bookKey: string, bytes: number | undefined, lessons: LessonRow[]): BankMeta => ({
  bookKey,
  file: `${bookKey.replaceAll('|', '_')}.json`,
  ...(bytes === undefined ? {} : { bytes }),
  questions: 100,
  problems: 0,
  lessons
});

const arabic = meta('g|sec-1|arabic|ar', 300_000, [
  lesson('1', 'درس عربي أول', 1, 10),
  lesson('2', 'درس عربي تاني', 11, 20)
]);
const chemistry = meta('g|sec-1|chemistry|ar', 500_000, [
  lesson('1', 'درس كيميا أول', 1, 10),
  lesson('2', 'درس كيميا تاني', 11, 20)
]);
const physics = meta('g|sec-1|physics|ar', undefined, [lesson('1', 'درس فيزيا', 1, 10)]);

const session = (over: Partial<StudySession>): StudySession =>
  ({
    id: Math.random().toString(36),
    dayIndex: 0,
    date: '2026-12-21',
    chapterTitle: '',
    chapterTitleAr: '',
    pageFrom: 1,
    pageTo: 10,
    durationMinutes: 45,
    kind: 'study',
    roundNumber: 0,
    title: '',
    titleAr: '',
    isCompleted: false,
    ...over
  }) as StudySession;

const mistake = (over: Partial<MistakeEntry>): MistakeEntry =>
  ({
    questionId: 'q1',
    lessonId: 'g|sec-1|chemistry|ar|2',
    lessonTitle: 'درس كيميا تاني',
    prompt: 'سؤال',
    format: 'mcq',
    answer: 'أ',
    attempts: 1,
    firstWrongAt: '2026-12-20T10:00:00Z',
    lastWrongAt: '2026-12-20T10:00:00Z',
    dueOn: '2026-12-22',
    ...over
  }) as MistakeEntry;

const quiz = (lessonId: string, correct: number, total: number): QuizResult => ({
  lessonId,
  lessonTitle: 'درس',
  correct,
  total,
  at: '2026-12-20T10:00:00Z'
});

const TODAY = '2026-12-21';

test('the plan window is today plus six days, mock sessions stay out', () => {
  const pack = buildOfflinePack({
    metas: [arabic],
    today: TODAY,
    sessions: [
      session({ date: '2026-12-20', subjectId: 'arabic', pageFrom: 11, pageTo: 20 }),
      session({ date: '2026-12-21', subjectId: 'arabic', pageFrom: 1, pageTo: 10 }),
      session({ date: '2026-12-27', subjectId: 'arabic', pageFrom: 11, pageTo: 20 }),
      session({ date: '2026-12-28', subjectId: 'arabic', pageFrom: 1, pageTo: 10 })
    ]
  });
  assert.equal(pack.windowStart, '2026-12-21');
  assert.equal(pack.windowEnd, '2026-12-27');
  assert.deepEqual(
    pack.files[0].lessons.map(l => [l.lessonId, l.date]),
    [
      ['g|sec-1|arabic|ar|1', '2026-12-21'],
      ['g|sec-1|arabic|ar|2', '2026-12-27']
    ]
  );

  const mockOnly = buildOfflinePack({
    metas: [arabic],
    today: TODAY,
    sessions: [session({ kind: 'mock', subjectId: 'arabic' })]
  });
  assert.equal(mockOnly.lessonCount, 0);
});

test('a session only pulls banks of its own subject, old plans without one still match', () => {
  const pack = buildOfflinePack({
    metas: [arabic, chemistry],
    today: TODAY,
    sessions: [session({ subjectId: 'arabic', pageFrom: 1, pageTo: 10 })]
  });
  assert.deepEqual(pack.files.map(f => f.bookKey), ['g|sec-1|arabic|ar']);

  const oldPlan = buildOfflinePack({
    metas: [arabic, chemistry],
    today: TODAY,
    sessions: [session({ pageFrom: 1, pageTo: 10 })]
  });
  assert.equal(oldPlan.files.length, 2);
});

test('lessons dedupe across sources and a bank downloads once', () => {
  const pack = buildOfflinePack({
    metas: [arabic, chemistry],
    today: TODAY,
    includeWeakLessons: true,
    sessions: [
      session({ subjectId: 'arabic', pageFrom: 1, pageTo: 10 }),
      session({ subjectId: 'arabic', pageFrom: 11, pageTo: 20, date: '2026-12-22' })
    ],
    mistakes: [mistake({ lessonId: 'g|sec-1|arabic|ar|1' })],
    quizResults: [quiz('g|sec-1|arabic|ar|1', 1, 10), quiz('g|sec-1|chemistry|ar|1', 2, 10)]
  });
  assert.equal(pack.files.length, 2);
  assert.equal(pack.lessonCount, 3);
  assert.deepEqual(pack.sourceCounts, { plan: 2, mistake: 0, weak: 1 });
  assert.equal(pack.files[0].lessons.length, 2);
  assert.equal(pack.totalBytes, 800_000);
});

test('weak lessons never enter the pack when the guardian sees weakness', () => {
  const base = {
    metas: [chemistry],
    today: TODAY,
    quizResults: [quiz('g|sec-1|chemistry|ar|1', 1, 10)]
  };
  assert.equal(buildOfflinePack({ ...base, includeWeakLessons: false }).lessonCount, 0);
  assert.equal(buildOfflinePack({ ...base }).lessonCount, 0);
  const visible = buildOfflinePack({ ...base, includeWeakLessons: true });
  assert.equal(visible.lessonCount, 1);
  assert.equal(visible.sourceCounts.weak, 1);
});

test('active mistake lessons join by earliest due date, mastered ones stay out', () => {
  const pack = buildOfflinePack({
    metas: [arabic, chemistry],
    today: TODAY,
    mistakes: [
      mistake({ lessonId: 'g|sec-1|chemistry|ar|2', dueOn: '2026-12-25' }),
      mistake({ questionId: 'q2', lessonId: 'g|sec-1|arabic|ar|2', dueOn: '2026-12-22' }),
      mistake({ questionId: 'q3', lessonId: 'g|sec-1|arabic|ar|1', masteredAt: '2026-12-20T12:00:00Z' }),
      mistake({ questionId: 'q4', lessonId: 'g|sec-1|biology|ar|1' })
    ]
  });
  assert.deepEqual(
    pack.files.flatMap(f => f.lessons.map(l => l.lessonId)),
    ['g|sec-1|arabic|ar|2', 'g|sec-1|chemistry|ar|2']
  );
  assert.deepEqual(pack.sourceCounts, { plan: 0, mistake: 2, weak: 0 });
});

test('file and lesson caps truncate honestly instead of ballooning', () => {
  const sessions = [
    session({ subjectId: 'arabic', pageFrom: 1, pageTo: 10 }),
    session({ subjectId: 'chemistry', pageFrom: 1, pageTo: 10 }),
    session({ subjectId: 'physics', pageFrom: 1, pageTo: 10 })
  ];
  const cappedFiles = buildOfflinePack({
    metas: [arabic, chemistry, physics],
    today: TODAY,
    sessions,
    maxFiles: 2
  });
  assert.equal(cappedFiles.files.length, 2);
  assert.equal(cappedFiles.truncated, true);

  const cappedLessons = buildOfflinePack({
    metas: [arabic],
    today: TODAY,
    sessions: [
      session({ subjectId: 'arabic', pageFrom: 1, pageTo: 10 }),
      session({ subjectId: 'arabic', pageFrom: 11, pageTo: 20, date: '2026-12-22' })
    ],
    maxLessons: 1
  });
  assert.equal(cappedLessons.lessonCount, 1);
  assert.equal(cappedLessons.truncated, true);
});

test('malformed manifest, plan, and records produce an empty pack, never a throw', () => {
  const pack = buildOfflinePack({
    metas: [
      null,
      { bookKey: 'g|sec-1|arabic|ar', file: '../secret.json', lessons: [] },
      { bookKey: 'broken', file: 'x.json', lessons: [] },
      arabic
    ] as unknown as BankMeta[],
    today: 'not-a-date',
    sessions: [session({ date: '2026-13-40' }), null] as unknown as StudySession[],
    mistakes: [null, { lessonId: 42 }] as unknown as MistakeEntry[],
    quizResults: null,
    includeWeakLessons: true
  });
  assert.equal(pack.lessonCount, 0);
  assert.equal(pack.totalBytes, null);

  const badSessions = buildOfflinePack({
    metas: [arabic],
    today: TODAY,
    sessions: [
      session({ subjectId: 'arabic', pageFrom: Number.NaN, pageTo: 10 }),
      session({ subjectId: 'arabic', pageFrom: 0, pageTo: 0 })
    ]
  });
  assert.equal(badSessions.lessonCount, 0);
});

test('size is only claimed when every bank size is known', () => {
  const known = buildOfflinePack({
    metas: [arabic],
    today: TODAY,
    sessions: [session({ subjectId: 'arabic' })]
  });
  assert.equal(known.totalBytes, 300_000);

  const unknown = buildOfflinePack({
    metas: [arabic, physics],
    today: TODAY,
    sessions: [session({ subjectId: 'arabic' }), session({ subjectId: 'physics' })]
  });
  assert.equal(unknown.files.length, 2);
  assert.equal(unknown.totalBytes, null);
});

test('byte formatting is readable in both languages and honest about garbage', () => {
  assert.equal(formatBytes(512, true), '512 بايت');
  assert.equal(formatBytes(1536, true), '1.5 كيلوبايت');
  assert.equal(formatBytes(300_000, true), '293 كيلوبايت');
  assert.equal(formatBytes(2_800_000, true), '2.7 ميجابايت');
  assert.equal(formatBytes(2_800_000, false), '2.7 MB');
  assert.equal(formatBytes(null, true), 'غير معروف');
  assert.equal(formatBytes(Number.NaN, false), 'unknown');
  assert.equal(formatBytes(-5, true), 'غير معروف');
});

test('dates validate and cross month boundaries', () => {
  assert.equal(isIsoDate('2026-12-21'), true);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('21-12-2026'), false);
  assert.equal(addDaysIso('2026-12-29', 6), '2027-01-04');
});

test('bank images are same-origin, lesson-scoped, deduped, and capped', () => {
  const bank = {
    questions: [
      { lessonId: 'a|1', image: '/questions/book/one.webp' },
      { lessonId: 'a|1', image: '/questions/book/one.webp' },
      { lessonId: 'a|2', image: '/questions/book/two.webp' },
      { lessonId: 'a|1', image: 'https://evil.example/x.webp' },
      { lessonId: 'a|1', image: '/questions/../secret' },
      { lessonId: 'a|1' },
      null
    ]
  };
  assert.deepEqual(extractBankImageUrls(bank, new Set(['a|1'])), ['/questions/book/one.webp']);
  assert.deepEqual(extractBankImageUrls(bank, undefined, 1), ['/questions/book/one.webp']);
  assert.deepEqual(extractBankImageUrls(null), []);
  assert.deepEqual(extractBankImageUrls({ questions: 'nope' }), []);
});

/* بدائل الكاش والشبكة لاختبار التنزيل من غير متصفح */

class FakeCache implements PackCacheLike {
  store = new Map<string, PackResponseLike>();
  async put(url: string, response: PackResponseLike): Promise<void> {
    this.store.set(url, response);
  }
  async delete(url: string): Promise<boolean> {
    return this.store.delete(url);
  }
  async match(url: string): Promise<unknown> {
    return this.store.get(url);
  }
}

class FakeCacheStorage implements PackCacheStorageLike {
  caches = new Map<string, FakeCache>();
  async open(name: string): Promise<PackCacheLike> {
    if (!this.caches.has(name)) this.caches.set(name, new FakeCache());
    return this.caches.get(name) as FakeCache;
  }
  async keys(): Promise<string[]> {
    return [...this.caches.keys()];
  }
  async match(url: string): Promise<unknown> {
    for (const cache of this.caches.values()) {
      const hit = await cache.match(url);
      if (hit) return hit;
    }
    return undefined;
  }
}

const response = (
  body: unknown,
  ok = true,
  status = 200,
  headers?: Record<string, string>
): PackResponseLike => ({
  ok,
  status,
  clone: () => response(body, ok, status, headers),
  json: async () => body,
  headers: headers ? { get: (name: string) => headers[name] ?? headers[name.toLowerCase()] ?? null } : undefined
});

const twoBookPack = () =>
  buildOfflinePack({
    metas: [arabic, chemistry],
    today: TODAY,
    sessions: [session({ subjectId: 'arabic' }), session({ subjectId: 'chemistry' })]
  });

test('download stores manifest, banks, and lesson images, and evicts stale copies', async () => {
  const storage = new FakeCacheStorage();
  const stale = (await storage.open('ssp-old-build')) as FakeCache;
  await stale.put('/data/questions/g_sec-1_arabic_ar.json', response({ old: true }));

  const seenHeaders: Array<Record<string, string> | undefined> = [];
  const fetchFn: PackFetch = async (url, init) => {
    seenHeaders.push(init?.headers);
    if (url === MANIFEST_URL) return response({ version: 1, banks: [] });
    if (url.endsWith('.json')) {
      return response({
        questions: [
          { lessonId: 'g|sec-1|arabic|ar|1', image: '/questions/arabic/fig.webp' },
          { lessonId: 'g|sec-1|chemistry|ar|1', image: '/questions/chem/fig.webp' },
          { lessonId: 'g|sec-1|arabic|ar|2', image: '/questions/arabic/not-in-pack.webp' }
        ]
      });
    }
    return response('image-bytes');
  };

  const progress: number[] = [];
  const result = await downloadOfflinePack(twoBookPack(), {
    fetchFn,
    cacheStorage: storage,
    onProgress: p => progress.push(p.done),
    fetchAnswers: async () => ({})
  });

  assert.equal(result.cancelled, false);
  assert.equal(result.banksStored, 2);
  assert.equal(result.imagesStored, 2);
  assert.deepEqual(result.failed, []);
  assert.ok(seenHeaders.every(h => h?.[PACK_DOWNLOAD_HEADER] === '1'));
  const packCache = storage.caches.get(PACK_CACHE_NAME) as FakeCache;
  assert.ok(packCache.store.has(MANIFEST_URL));
  assert.ok(packCache.store.has('/questions/arabic/fig.webp'));
  assert.equal(packCache.store.has('/questions/arabic/not-in-pack.webp'), false);
  assert.equal(stale.store.has('/data/questions/g_sec-1_arabic_ar.json'), false);
  assert.equal(progress[progress.length - 1], 5);
});

test('الحزمة بتخزّن البنك بالإجابات اللي جت من السيرفر', async () => {
  const storage = new FakeCacheStorage();
  const fetchFn: PackFetch = async url => {
    if (url === MANIFEST_URL) return response({ version: 1, banks: [] });
    return response({
      questions: [
        { id: 'q1', lessonId: 'g|sec-1|arabic|ar|1', prompt: 'سؤال' },
        { id: 'q2', lessonId: 'g|sec-1|arabic|ar|1', prompt: 'سؤال تاني' }
      ]
    });
  };
  const result = await downloadOfflinePack(twoBookPack(), {
    fetchFn,
    cacheStorage: storage,
    ownerUid: 'uid-student',
    fetchAnswers: async bookKey => ({ q1: { answer: `إجابة ${bookKey}` } })
  });
  assert.equal(result.banksStored, 2);
  const packCache = storage.caches.get(PACK_CACHE_NAME) as FakeCache;
  const stored = packCache.store.get('/data/questions/g_sec-1_arabic_ar.json');
  assert.ok(stored, 'البنك مفروض يكون متخزّن في كاش الحزمة');
  const bank = (await stored.json()) as { questions: { id: string; answer?: string }[] };
  assert.equal(bank.questions[0].answer, 'إجابة g|sec-1|arabic|ar');
  // النسخة بتتحمل مالكها: السيرفر مش بيرجّعها لحد تاني على نفس الجهاز
  assert.equal(stored.headers?.get(PACK_OWNER_HEADER) ?? null, 'uid-student');
});

test('بنك من غير إجابات (=السيرفر رافض) مش بيتخزّن: مذاكرة أوفلاين من غير إجابة مفيش', async () => {
  const storage = new FakeCacheStorage();
  const fetchFn: PackFetch = async url => {
    if (url === MANIFEST_URL) return response({ version: 1, banks: [] });
    return response({ questions: [{ id: 'q1', lessonId: 'g|sec-1|arabic|ar|1' }] });
  };
  const result = await downloadOfflinePack(twoBookPack(), {
    fetchFn,
    cacheStorage: storage,
    ownerUid: 'uid-student',
    fetchAnswers: async () => {
      throw new Error('sign-in-required');
    }
  });
  assert.equal(result.banksStored, 0);
  assert.equal(result.failed.length, 2);
  assert.equal(result.failed[0].kind, 'bank');
  assert.match(result.failed[0].reason, /sign-in-required/);
  const packCache = storage.caches.get(PACK_CACHE_NAME) as FakeCache;
  assert.equal(packCache.store.has('/data/questions/g_sec-1_arabic_ar.json'), false);
});

test('من غير مالك النسخة: البنك بيتخزّن من غير إجابات (قفل افتراضي)', async () => {
  const storage = new FakeCacheStorage();
  const fetchFn: PackFetch = async url => {
    if (url === MANIFEST_URL) return response({ version: 1, banks: [] });
    return response({ questions: [{ id: 'q1', lessonId: 'g|sec-1|arabic|ar|1' }] });
  };
  let asked = 0;
  const result = await downloadOfflinePack(twoBookPack(), {
    fetchFn,
    cacheStorage: storage,
    fetchAnswers: async () => {
      asked += 1;
      return { q1: { answer: 'إجابة' } };
    }
  });
  // من مالك معروف: السيرفر ماتبعثش إلى السرير بالعنوان
  assert.equal(asked, 0, 'من مالك منُستغل عن السرير');
  assert.equal(result.banksStored, 2);
  const packCache = storage.caches.get(PACK_CACHE_NAME) as FakeCache;
  const stored = packCache.store.get('/data/questions/g_sec-1_arabic_ar.json');
  assert.ok(stored);
  const bank = (await stored.json()) as { questions: { id: string; answer?: string }[] };
  assert.equal(bank.questions[0].answer, undefined, 'النسخة مافيها إجابة');
  assert.equal(stored.headers?.get(PACK_OWNER_HEADER) ?? null, null, 'مفيش مالك يعنى النسخة');
});

test('a failed file is reported per file and the rest still downloads', async () => {
  const storage = new FakeCacheStorage();
  const fetchFn: PackFetch = async url => {
    if (url.includes('chemistry')) return response(null, false, 404);
    return response({ questions: [] });
  };
  const result = await downloadOfflinePack(twoBookPack(), {
    fetchFn,
    cacheStorage: storage,
    fetchAnswers: async () => ({})
  });
  assert.equal(result.banksStored, 1);
  assert.equal(result.failed.length, 1);
  assert.equal(result.failed[0].kind, 'bank');
  assert.match(result.failed[0].reason, /404/);
  assert.ok(result.storedUrls.includes(MANIFEST_URL));
});

test('cancelling stops what is left and keeps what already stored', async () => {
  const storage = new FakeCacheStorage();
  const controller = new AbortController();
  const fetchFn: PackFetch = async url => {
    if (url.includes('arabic')) controller.abort();
    return response({ questions: [] });
  };
  const result = await downloadOfflinePack(twoBookPack(), {
    fetchFn,
    cacheStorage: storage,
    signal: controller.signal,
    fetchAnswers: async () => ({})
  });
  assert.equal(result.cancelled, true);
  assert.ok(result.storedUrls.includes(MANIFEST_URL));
  assert.equal(result.banksStored, 1);
});

test('without cache storage the download fails honestly instead of pretending', async () => {
  const result = await downloadOfflinePack(twoBookPack(), { cacheStorage: null });
  assert.equal(result.banksStored, 0);
  assert.equal(result.failed[0].reason, 'cache-storage-unavailable');
});

test('cached check and delete span every cache', async () => {
  const storage = new FakeCacheStorage();
  const packCache = (await storage.open(PACK_CACHE_NAME)) as FakeCache;
  const shell = (await storage.open('ssp-build')) as FakeCache;
  await packCache.put('/data/questions/a.json', response({}));
  await shell.put('/data/questions/b.json', response({}));
  await shell.put('/', response({}));

  const found = await cachedPackUrls(['/data/questions/a.json', '/data/questions/b.json', '/data/questions/c.json'], storage);
  assert.deepEqual([...found].sort(), ['/data/questions/a.json', '/data/questions/b.json']);

  const deleted = await deletePackUrls(['/data/questions/a.json', '/data/questions/b.json'], storage);
  assert.equal(deleted, 2);
  assert.ok(shell.store.has('/'));
});

test('storage estimate and pack record parsing never invent numbers', () => {
  assert.equal(freeStorageBytes({ usage: 100, quota: 1000 }), 900);
  assert.equal(freeStorageBytes({ usage: 2000, quota: 1000 }), 0);
  assert.equal(freeStorageBytes(null), null);
  assert.equal(freeStorageBytes({ quota: 1000 }), null);
  assert.equal(packExceedsFreeStorage({ usage: 900, quota: 1000 }, 200), true);
  assert.equal(packExceedsFreeStorage({ usage: 900, quota: 1000 }, 50), false);
  assert.equal(packExceedsFreeStorage(null, 200), false);
  assert.equal(packExceedsFreeStorage({ usage: 900, quota: 1000 }, null), false);

  assert.equal(packRecordKey('student-1'), 'ssp_offline_pack_student-1');
  assert.equal(packRecordKey(null), 'ssp_offline_pack_anon');
  assert.equal(parsePackRecord(null), null);
  assert.equal(parsePackRecord('not json'), null);
  assert.equal(parsePackRecord('{"downloadedAt":"junk"}'), null);
  assert.deepEqual(
    parsePackRecord('{"downloadedAt":"2026-12-21T10:00:00Z","urls":["/a",42],"lessonCount":3.7,"bytes":-1}'),
    { downloadedAt: '2026-12-21T10:00:00Z', urls: ['/a'], lessonCount: 3, bytes: null }
  );
});

/**
 * ثغرة اتقفلت ٢٣/١٢: الحزمة كانت بتنزّل بنك الدرس كله (١٢٢ سؤال) للطالب
 * المجاني اللي بياخد ١٠ في الشاشة. دلوقتي الحزمة بتنزّل نفس اللي باقته
 * بتسمح له بيه، والقص بنفس ترتيب الكويز.
 */
test('الحزمة بتحترم حد الباقة: مجاني ١٠ أسئلة لكل درس', () => {
  const bankMeta: BankMeta = {
    bookKey: 'g|sec-3|chemistry|ar',
    file: 'g_sec-3_chemistry_ar.json',
    questions: 60,
    problems: 0,
    lessons: [
      ['1', 'درس أول', 1, 10, 30, 0, 30, 0],
      ['2', 'درس تاني', 11, 20, 30, 0, 30, 0]
    ] as LessonRow[]
  };
  const session = (id: string, page: number) =>
    ({
      id,
      date: TODAY,
      lessonId: `sec-3|chemistry|ch-1|${page}`,
      subjectId: 'chemistry',
      chapterTitle: '',
      pageFrom: page,
      pageTo: page + 5,
      durationMinutes: 45,
      kind: 'study',
      roundNumber: 0,
      title: '',
      titleAr: '',
      isCompleted: false
    }) as StudySession;

  const free = buildOfflinePack({
    metas: [bankMeta],
    today: TODAY,
    sessions: [session('s1', 1), session('s2', 11)],
    perLessonCap: 10
  });
  assert.equal(free.perLessonCap, 10);
  assert.deepEqual(free.files[0].lessons.map(l => l.questions), [10, 10]);
  assert.equal(free.questionCount, 20);

  // باقة بتفتح كل الأسئلة: الحزمة زي ما هي
  const pro = buildOfflinePack({ metas: [bankMeta], today: TODAY, sessions: [session('s1', 1)], perLessonCap: Infinity });
  assert.equal(pro.perLessonCap, Infinity);
  assert.deepEqual(pro.files[0].lessons.map(l => l.questions), [30]);
});

test('capBankQuestions بيقصّ الأسئلة المخزّنة بنفس ترتيب الكويز', () => {
  const q = (id: string, lessonId: string, printed: boolean, format: 'mcq' | 'open') =>
    ({ id, lessonId, prompt: id, source: printed ? 'printed' : 'authored', format, answer: 'أ', options: [] }) as never;
  const bank = {
    bookKey: 'g|sec-3|chemistry|ar',
    generated: true as const,
    questions: [
      q('a1', 'L1', false, 'mcq'), // مولّد مصحح
      q('p1', 'L1', true, 'mcq'), // مطبوع مصحح (الأولوية ١)
      q('p2', 'L1', true, 'open'), // مطبوع للمراجعة (٢)
      q('p3', 'L1', true, 'mcq'), // مطبوع مصحح
      q('x1', 'L2', true, 'mcq')
    ],
    perLesson: [
      { lessonId: 'L1', title: 'أول', count: 4 },
      { lessonId: 'L2', title: 'تاني', count: 1 }
    ]
  };
  const capped = capBankQuestions(bank, 2);
  assert.deepEqual(capped.questions.map(item => item.id), ['p1', 'p3', 'x1']);
  assert.deepEqual(capped.perLesson.map(l => l.count), [2, 1]);

  // من غير حد: نفس البنك بالحرف
  assert.equal(capBankQuestions(bank, Infinity), bank);
});
