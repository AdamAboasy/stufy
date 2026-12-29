/**
 * إجابات بنك واحد — نسخة Next (نفس سلوك `api/question-answers.ts` في Vite).
 *
 * الطلب لازم يكون بـFirebase ID token صحيح، والسيرفر بيتأكد إن البنك ده من
 * بنوك الطالب (نفس فلتر banksForStudent) قبل ما يرجّع أي إجابة.
 * المنطق مستورد من `api/_lib` (مفيش نسخة تانية منه).
 */
import { NextResponse } from 'next/server';
import { verifyIdToken } from '../../../../api/_lib/idtoken';
import { resolveBankAccess } from '../../../../api/_lib/entitlement';
import { loadBankAnswers } from '../../../../api/_lib/protectedQuestions';

export const runtime = 'nodejs';

export async function GET(request: Request): Promise<NextResponse> {
  const env = process.env;
  const projectId = env.FIREBASE_PROJECT_ID || 'study-managment-45332';

  const header = request.headers.get('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const auth = await verifyIdToken(token, projectId);
  if (!auth.ok) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });

  const bookKey = new URL(request.url).searchParams.get('bank') ?? '';
  const access = await resolveBankAccess(auth.uid, bookKey);
  if (!access.ok) {
    return NextResponse.json({ ok: false, error: access.error ?? 'forbidden' }, { status: access.status });
  }

  const answers = await loadBankAnswers(bookKey);
  if (!answers) return NextResponse.json({ ok: false, error: 'answers-not-found' }, { status: 404 });

  return NextResponse.json(
    { ok: true, bank: bookKey, answers },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
