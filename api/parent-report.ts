// Vercel cron: تقرير أولياء الأمور الأسبوعي (الفجوة 4 من خطة التنفيذ).
//
//   POST /api/parent-report — بيجيبه Vercel Cron: `0 18 * * 0` (الأحد ١٨:٠٠
//   UTC = ٢٠:٠٠ القاهرة شتويًا / ٢١:٠٠ صيفًا) مع CRON_SECRET في الهيدرز.
//
// القواعد:
// - باب داخلي: الأحد بعد ٢٠:٠٠ بتوقيت القاهرة (لو اتشغل في وقت تاني → skip).
// - علامة `appMeta/parentReport.lastSentOn` = نفس يوم التنفيذ، فتشغيل تاني
//   في نفس الأسبوع مابيبعتش تاني (نفس منطق «تذكير واحد في اليوم»).
// - ولي الأمر اللي معاه أكتر من طالب (أخوات) → رسالة واحدة فيها كل التقارير.
// - مفيش إيميل لحساب بلا طلبة، ولا لطالب بلا أي أصل في البيانات (التقرير
//   النقي بيرجع null)، ولا لحساب status غير active.
import { bearer, isPost, apiGuard, type ApiRequest, type ApiResponse } from './_lib/http.js';
import { localParts } from './send-reminders.js';
import {
  getFirestoreDocument,
  runQueryFirestore,
  patchFirestoreDocument,
  fsString,
  decodeFirestoreDocument,
  FirestoreRestError
} from './_lib/firestore.js';
import { buildStudentReportSection, parentReportSubject, SECTION_SEPARATOR } from './_lib/parentReportEmail.js';
import type { Student } from '../src/types/index.js';

/** حد أقصى لأولياء الأمور في تشغيل واحد (حماية من الاندفاع) */
const PARENTS_CAP = 500;
/** الحقول اللي التقرير محتاجها من مستند الطالب — مش بنحمّل الخطة كاملة أكتر من لزومها */
const STUDENT_FIELDS = ['fullNameAr', 'fullName', 'generatedPlan', 'quizResults'];

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);

const sendMail = async (to: string, subject: string, text: string): Promise<boolean> => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: process.env.NOTIFY_FROM || 'SSP <onboarding@resend.dev>',
        to: [to],
        subject,
        text,
        html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.8;white-space:pre-wrap">${escapeHtml(text)}</div>`
      })
    });
    return r.ok;
  } catch {
    return false;
  }
};

async function handler(req: ApiRequest, res: ApiResponse): Promise<unknown> {
  if (!isPost(req)) return res.status(405).json({ ok: false, error: 'method' });

  const secret = process.env.CRON_SECRET;
  const given = bearer(req.headers);
  if (!secret || given !== secret) return res.status(401).json({ ok: false, error: 'unauthorized' });

  // باب الأحد ٢٠:٠٠–٢٣:٠٠ بتوقيت القاهرة
  const parts = localParts(new Date(), 'Africa/Cairo');
  if (parts.weekday !== 0 || parts.minutes < 20 * 60 || parts.minutes >= 23 * 60) {
    return res.status(200).json({ ok: true, skipped: 'not-sunday-20cairo', on: parts.iso });
  }

  try {
    // علامة الأسبوع — نفس اليوم ما يتبعتش تاني
    const marker = await getFirestoreDocument('appMeta', 'parentReport');
    if (fsString(marker, 'lastSentOn') === parts.iso) {
      return res.status(200).json({ ok: true, skipped: 'already-sent', on: parts.iso });
    }

    const parentRows = await runQueryFirestore('parents', { pageSize: PARENTS_CAP });
    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const parentDoc of parentRows) {
      const parent = decodeFirestoreDocument(parentDoc);
      const email = String(parent.email || '').trim().toLowerCase();
      const status = String(parent.status || '');
      const studentIds = Array.isArray(parent.studentIds)
        ? parent.studentIds.map(value => String(value)).filter(Boolean)
        : [];
      if (status !== 'active' || !email || studentIds.length === 0) {
        skipped += 1;
        continue;
      }

      const sections: string[] = [];
      const names: string[] = [];
      for (const studentId of studentIds.slice(0, 6)) {
        const rows = await runQueryFirestore('students', {
          where: { field: 'studentId', value: studentId },
          select: STUDENT_FIELDS,
          pageSize: 1
        });
        if (!rows[0]) continue;
        const student = decodeFirestoreDocument(rows[0]) as unknown as Student;
        const section = buildStudentReportSection(student, parts.iso);
        if (section) {
          sections.push(section);
          names.push(student.fullNameAr || student.fullName || 'الطالب');
        }
      }

      if (sections.length === 0) {
        skipped += 1;
        continue;
      }

      const okMail = await sendMail(email, parentReportSubject(names), sections.join(SECTION_SEPARATOR));
      if (okMail) sent += 1;
      else failed += 1;
    }

    // علامة الأسبوع بتتسجّل بعد المعالجة — لو الرحلة وقعت في النص، الأسبوع
    // كله بيتفوت (أحسن من تكرار الإرسال)، والتقرير الجاي الأسبوع الجاي.
    await patchFirestoreDocument('appMeta', 'parentReport', { lastSentOn: { stringValue: parts.iso } });

    return res.status(200).json({ ok: true, sent, skipped, failed, on: parts.iso });
  } catch (error) {
    if (error instanceof FirestoreRestError) {
      return res.status(error.status).json({ ok: false, error: error.code });
    }
    return res.status(500).json({ ok: false, error: 'internal' });
  }
}

// أي خطأ غير متوقع بيرجع { ok:false, error } بدل 500 فاضي (شوف apiGuard)
export default apiGuard(handler);
