/**
 * protect-question-answers — نقل الإجابات من الملفات الساكنة لـFirestore
 * ========================================================================
 * ليه الملف ده موجود؟
 *
 * بنوك الأسئلة كانت بتتنزل ساكنة من `/data/questions/*.json` — نص السؤال
 * **والإجابة** مع بعض. أي حد على النت (من غير حساب، ومن غير اشتراك) كان
 * يقدر ينزّل الـ٢٤٤ ملف (~١٠٩ ميجا) ويطلع بمفتاح الإجابات كامل.
 *
 * الفصل بقى كده:
 *   - النسخة الساكنة: نص السؤال والخيارات بس.
 *   - الإجابات: في Firestore (مجموعة `protectedQuestions`)، ممنوعة للعميل
 *     في `firestore.rules`، والسيرفر بس هو اللي بيقراها.
 *
 * فالمهمة هنا: تاخد الإجابات من المصدر، تكتبها في Firestore، وبعدين تنضّف
 * المصدر (تشيل الإجابات من ملفات `src/data/questions/*.json`).
 *
 * التشغيل (مرة واحدة، وبحساب الخدمة):
 *   FIREBASE_SERVICE_ACCOUNT='{...}' npm run questions:protect
 *
 * أوضاع:
 *   migrate    — يكتب الإجابات في Firestore وبعدين ينضّف المصدر.
 *   --check  — فحص بس: كل بنك في المصدر لازم يكون إجاباته في Firestore،
 *              والمصدر لازم يكون نضيف (من غير إجابات). بيستخدمه CI.
 *   --sanitize-only — ينضّف المصدر بس (من غير كتابة) — Firestore المفروض
 *              يكون فيها الإجابات بالفعل.
 *   --dry-run — بيقول هيكتب إيه، من غير ما يكتب.
 *   --from <مجلد> — يقرأ البنوك الكاملة من مجلد **بره الريبو** (نسخة محلية
 *              خاصة فيها الإجابات) بدل ما يقراها من المصدر. ده اللي بيخلّي
 *              تعديل المحتوى ممكن بعد التنضيف: المصدر في الريبو نضيف من
 *              الإجابات، والنسخة الخاصة هي اللي فيها الإجابات.
 *
 * بعد ما المصدر ينضّف، أي تعديل جديد على الأسئلة بيمشي بالترتيب ده:
 *   ١) عدّل نص السؤال في `src/data/questions/*.json` (من غير إجابة).
 *   ٢) عدّل الإجابة في النسخة الخاصة (بره الريبو).
 *   ٣) `npm run questions:protect -- --from ../المسار` — الإجابات بتروح Firestore.
 *   ٤) `npm run questions:index` يحدّث النسخة الساكنة والمانيفست.
 */
import { createSign } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QuestionBank } from '../src/lib/questions.ts';
import { extractBankAnswers, bankLeaksAnswers, stripBankAnswers } from '../src/lib/protectedQuestions.ts';
import {
  PROTECTED_COLLECTION,
  chunkAnswers,
  MAX_CHUNK_BYTES
} from '../api/_lib/protectedQuestions.ts';
import { deleteFirestoreDocument, runQueryFirestore } from '../api/_lib/firestore.ts';

const SRC_DIR = 'src/data/questions';

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const sanitizeOnly = args.includes('--sanitize-only');
const dryRun = args.includes('--dry-run');
const fromIndex = args.indexOf('--from');
/** مجلد البنوك الكاملة (بالإجابات) لو بره الريبو */
const fromDir = fromIndex >= 0 ? String(args[fromIndex + 1] ?? '').trim() : '';

interface BankAnswersFile {
  file: string;
  /** مصدر الإجابات: المجلد الخاص لو اتحدد،.Source من غيره */
  bank: QuestionBank;
  /** الملف في الريبو (هو اللي بينضّف) */
  repoBank: QuestionBank;
  answers: ReturnType<typeof extractBankAnswers>;
  /** المصدر فيه إجابات → لازم تتكتب في Firestore */
  leaking: boolean;
  /** الملف في الريبو فيه إجابات → لازم ينضّف */
  repoLeaking: boolean;
}

/**
 * ملف البنك: الإجابات بتتحسب من مجلدbanks (الخاص لو اتحدد،.Source من غيرها)
 * والنسخة الساكنة بتتنضّف من `SRC_DIR` دايماً (دي اللي في الريبو).
 */
const readBanks = (): BankAnswersFile[] => {
  const answerDir = fromDir || SRC_DIR;
  const files = readdirSync(SRC_DIR)
    .filter(name => name.endsWith('.json') && name !== 'manifest.json')
    .sort();
  return files.map(file => {
    const answerPath = join(answerDir, file);
    // المجلد الخاص ممكن يكون ناقص بنك (لسه ما اتضافش) — المصدر هو اللي
    // بيفصل، والنسخة الخاصة هي اللي بتدي الإجابات.
    const bank = existsSync(answerPath)
      ? (JSON.parse(readFileSync(answerPath, 'utf8')) as QuestionBank)
      : (JSON.parse(readFileSync(join(SRC_DIR, file), 'utf8')) as QuestionBank);
    const repoBank =
      answerDir === SRC_DIR
        ? bank
        : (JSON.parse(readFileSync(join(SRC_DIR, file), 'utf8')) as QuestionBank);
    return {
      file,
      bank,
      repoBank,
      answers: extractBankAnswers(bank),
      leaking: bankLeaksAnswers(bank),
      repoLeaking: bankLeaksAnswers(repoBank)
    };
  });
};

/** نص البنك بعد التنضيف — نفس تنسيق المصدر عشان الـdiff يبقى مقروء */
const sanitizedText = (bank: QuestionBank): string => JSON.stringify(stripBankAnswers(bank), null, 1);

const docId = (bookKey: string, chunk: number): string => `${bookKey}__${chunk}`;

interface FirestoreServiceAccount {
  client_email?: string;
  private_key?: string;
  project_id?: string;
}

let cachedServiceAccount: FirestoreServiceAccount | null = null;
let cachedFirestoreToken: { value: string; exp: number } | null = null;

const serviceAccount = (): FirestoreServiceAccount => {
  if (cachedServiceAccount) return cachedServiceAccount;
  let account: FirestoreServiceAccount;
  try {
    account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '') as FirestoreServiceAccount;
  } catch {
    throw new Error('service-account-missing');
  }
  if (!account.client_email || !account.private_key) throw new Error('service-account-missing');
  cachedServiceAccount = account;
  return account;
};

const firestoreProjectId = (): string => {
  const project = process.env.FIREBASE_PROJECT_ID || serviceAccount().project_id;
  if (!project) throw new Error('project-missing');
  return project;
};

const firestoreApiKey = (): string => {
  const key =
    process.env.VITE_FIREBASE_API_KEY ||
    process.env.FIREBASE_API_KEY ||
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    '';
  if (!key) throw new Error('api-key-missing');
  return key;
};

const firestoreAccessToken = async (): Promise<string> => {
  if (cachedFirestoreToken && cachedFirestoreToken.exp > Date.now() + 60_000) {
    return cachedFirestoreToken.value;
  }
  const account = serviceAccount();
  const now = Math.floor(Date.now() / 1000);
  const b64url = (input: string): string => Buffer.from(input).toString('base64url');
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(account.private_key!, 'base64url');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claim}.${signature}`
    })
  });
  if (!response.ok) throw new Error('auth-failed');
  const data = (await response.json()) as { access_token?: string };
  const value = String(data.access_token || '');
  if (!value) throw new Error('auth-failed');
  cachedFirestoreToken = { value, exp: (now + 3600) * 1000 };
  return value;
};

const commitFirestoreDocument = async (id: string, fields: Record<string, unknown>): Promise<void> => {
  const project = firestoreProjectId();
  const key = firestoreApiKey();
  const token = await firestoreAccessToken();
  const name = `projects/${project}/databases/(default)/documents/${PROTECTED_COLLECTION}/${id}`;
  const url =
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:commit?key=${key}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ writes: [{ update: { name, fields } }] })
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 200);
    throw new Error(`firestore-write-failed: ${id}: HTTP ${response.status}: ${body}`);
  }
};

const existingDocIds = async (bookKey: string): Promise<string[]> => {
  const rows = await runQueryFirestore(PROTECTED_COLLECTION, {
    where: { field: 'bankId', value: bookKey },
    select: ['bankId', 'chunk']
  });
  return rows
    .map(row => String(row.name || '').split('/').pop() ?? '')
    .filter(Boolean);
};

const writeBank = async (bookKey: string, answers: Record<string, unknown>): Promise<number> => {
  const chunks = chunkAnswers(answers as never, MAX_CHUNK_BYTES);
  const wanted = new Set<string>();
  for (let index = 0; index < chunks.length; index += 1) {
    const id = docId(bookKey, index);
    wanted.add(id);
    const fields = {
      bankId: { stringValue: bookKey },
      chunk: { integerValue: String(index) },
      questions: { integerValue: String(Object.keys(answers).length) },
      payload: { stringValue: chunks[index] }
    };
    await commitFirestoreDocument(id, fields);
  }
  // أجزاء زايدة من نسخة قديمة (عدد الأجزاء اتغيّر) — نشيلها
  for (const id of await existingDocIds(bookKey)) {
    if (wanted.has(id)) continue;
    await deleteFirestoreDocument(PROTECTED_COLLECTION, id);
  }
  return chunks.length;
};

const main = async (): Promise<void> => {
  const banks = readBanks();
  const leaking = banks.filter(bank => bank.leaking);
  const totalAnswers = banks.reduce((sum, bank) => sum + Object.keys(bank.answers).length, 0);

  if (checkOnly) {
    let problems = 0;
    for (const bank of banks) {
      const ids = await existingDocIds(bank.bank.bookKey);
      if (ids.length === 0) {
        console.error(`✗ مفيش إجابات في Firestore للبنك ${bank.bank.bookKey}`);
        problems += 1;
        continue;
      }
      if (bank.leaking) {
        console.error(`✗ المصدر لسه فيه إجابات: ${bank.file}`);
        problems += 1;
      }
    }
    if (problems > 0) {
      console.error(`✗ ${problems} مشكلة. شغّل: npm run questions:protect`);
      process.exit(1);
    }
    console.log(`[questions:protect] تمام: ${banks.length} بنك · ${totalAnswers} إجابة في Firestore · المصدر نضيف`);
    return;
  }

  if (sanitizeOnly) {
    for (const bank of banks) {
      if (!bank.repoLeaking) continue;
      writeFileSync(join(SRC_DIR, bank.file), sanitizedText(bank.repoBank));
    }
    console.log(`[questions:protect] اتنضّف المصدر: ${leaking.length} ملف`);
    return;
  }

  if (dryRun) {
    console.log(
      `[questions:protect] هيتبعت لـFirestore: ${leaking.length} بنك · ${totalAnswers} إجابة ` +
        `(بعد التنضيف: ${banks.length - leaking.length} بنك نضيف)` +
        (fromDir ? ` · مصدر الإجابات: ${fromDir}` : '')
    );
    return;
  }

  // ١) الإجابات في Firestore أولًا — لو الكتابة فشلت المصدر يفضل زي ما هو.
  let written = 0;
  for (const bank of banks) {
    if (!bank.leaking) continue;
    const chunks = await writeBank(bank.bank.bookKey, bank.answers);
    written += 1;
    if (written <= 10 || written % 50 === 0) {
      console.log(`[questions:protect] ${written}/${leaking.length} بنك (${bank.bank.bookKey} → ${chunks} جزء)`);
    }
  }

  // ٢) بعد ما Firestore اتأكدت، المصدر (الملف في الريبو) ينضّف.
  for (const bank of banks) {
    if (!bank.repoLeaking) continue;
    writeFileSync(join(SRC_DIR, bank.file), sanitizedText(bank.repoBank));
  }

  const cleaned = banks.filter(bank => bank.repoLeaking).length;
  console.log(
    `[questions:protect] تم: ${written} بنك اتكتب في Firestore · ${cleaned} ملف اتنضّف · ` +
      `${totalAnswers} إجابة · شغّل npm run questions:index`
  );
};

main().catch(error => {
  console.error('[questions:protect] فشل:', error instanceof Error ? error.message : error);
  process.exit(1);
});
