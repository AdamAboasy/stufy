// Vercel cron: تذكير واحد في اليوم لكل طالب فعّل التذكير، في الساعته هو.
//
// القواعد (نفس src/lib/reminders.ts، والاختبار بيتأكد إن الاتنين متطابقين):
// - تذكير واحد في اليوم: بعد الإرسال بيتسجّل lastSentOn، فأي تشغيل تاني في نفس اليوم مابيبعتش.
// - النهاردة يوم راحة أو مفيش جلسة → مفيش تذكير.
// - الوقت عدّى والنافذة اتقفلت → اليوم بيتخطّى، ومفيش إرسال متأخر ولا قضاء.
// - مفيش محاولة تانية لو الإرسال فشل: اليوم بيتسجّل زي ما هو، والفرصة الجاية بكرة.
import { createSign } from 'node:crypto';

const WINDOW_MINUTES = 180;
const SCOPES = 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging';

/** أجزاء الوقت المحلي للطالب حسب المنطقة الزمنية المسجّلة مع إعداداته */
export const localParts = (now, timeZone) => {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || 'UTC',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short'
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map(p => [p.type, p.value]));
  const iso = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = Number(parts.hour === '24' ? '0' : parts.hour) * 60 + Number(parts.minute);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { iso, minutes, weekday };
};

/**
 * قرار الإرسال — خالص وقابل للاختبار.
 * @returns {{send: boolean, reason: string}}
 */
export const decideSend = ({ enabled, time, restDays, lastSentOn, iso, minutes, weekday, hasSession }) => {
  if (!enabled) return { send: false, reason: 'off' };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || ''))) return { send: false, reason: 'off' };
  if (Array.isArray(restDays) && restDays.includes(weekday)) return { send: false, reason: 'rest-day' };
  if (lastSentOn === iso) return { send: false, reason: 'already-sent' };
  if (!hasSession) return { send: false, reason: 'no-session' };
  const [h, m] = String(time).split(':').map(Number);
  const target = h * 60 + m;
  if (minutes < target) return { send: false, reason: 'too-early' };
  if (minutes - target > WINDOW_MINUTES) return { send: false, reason: 'missed-window' };
  return { send: true, reason: 'ok' };
};

const b64url = input => Buffer.from(input).toString('base64url');

const accessToken = async (serviceAccount) => {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: SCOPES,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(serviceAccount.private_key, 'base64url');
  const assertion = `${header}.${claim}.${signature}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  if (!r.ok) throw new Error(`token ${r.status}`);
  const data = await r.json();
  return data.access_token;
};

const fieldValue = (fields, key) => fields?.[key] ?? null;
const str = v => v?.stringValue ?? '';
const num = v => Number(v?.integerValue ?? v?.doubleValue ?? 0);
const bool = v => v?.booleanValue === true;
const arr = v => (v?.arrayValue?.values || []).map(x => Number(x.integerValue ?? x.doubleValue ?? 0));

const hasSessionToday = (studentFields, iso) => {
  const plan = fieldValue(studentFields, 'generatedPlan');
  const sessions = plan?.mapValue?.fields?.sessions?.arrayValue?.values || [];
  return sessions.some(s => str(s.mapValue?.fields?.date) === iso);
};

export default async function handler(req, res) {
  const env = process.env;
  const secret = env.CRON_SECRET;
  const given = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!secret || given !== secret) return res.status(401).json({ ok: false, error: 'unauthorized' });

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT || '');
  } catch {
    return res.status(503).json({ ok: false, error: 'service-account-missing' });
  }
  const projectId = env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
  if (!projectId) return res.status(503).json({ ok: false, error: 'project-missing' });

  let token;
  try {
    token = await accessToken(serviceAccount);
  } catch (error) {
    return res.status(503).json({ ok: false, error: 'auth-failed', detail: String(error.message || error) });
  }

  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  // الطلاب اللي فعّلوا التذكير بس
  const queryRes = await fetch(`${base}:runQuery`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'students' }],
        where: { fieldFilter: { field: { fieldPath: 'reminder.enabled' }, op: 'EQUAL', value: { booleanValue: true } } }
      }
    })
  });
  if (!queryRes.ok) return res.status(502).json({ ok: false, error: 'query-failed' });
  const rows = await queryRes.json();

  const now = new Date();
  const sent = [];
  const skipped = [];

  for (const row of rows) {
    const doc = row.document;
    if (!doc) continue;
    const uid = doc.name.split('/').pop();
    const fields = doc.fields || {};
    const reminder = fields.reminder?.mapValue?.fields || {};
    const timeZone = str(reminder.timeZone) || 'Africa/Cairo';
    const local = localParts(now, timeZone);
    const decision = decideSend({
      enabled: bool(reminder.enabled),
      time: str(reminder.time),
      restDays: arr(reminder.restDays),
      lastSentOn: str(reminder.lastSentOn),
      iso: local.iso,
      minutes: local.minutes,
      weekday: local.weekday,
      hasSession: hasSessionToday(fields, local.iso)
    });

    if (!decision.send) {
      skipped.push({ uid, reason: decision.reason });
      continue;
    }

    // نص الإشعار: عنوان جلسة النهاردة
    const sessions = fields.generatedPlan?.mapValue?.fields?.sessions?.arrayValue?.values || [];
    const todays = sessions.filter(s => str(s.mapValue?.fields?.date) === local.iso);
    const first = todays.find(s => s.mapValue?.fields?.isCompleted?.booleanValue !== true) || todays[0];
    const isArabic = str(fields.preferredLanguage) !== 'en';
    const sessionTitle = isArabic
      ? str(first?.mapValue?.fields?.titleAr)
      : str(first?.mapValue?.fields?.title);
    const title = isArabic ? 'وقت المذاكرة' : 'Study time';
    const body = sessionTitle ? (isArabic ? `النهاردة: ${sessionTitle}` : `Today: ${sessionTitle}`) : (isArabic ? 'جلسة النهاردة مستنياك' : 'Today\'s session is waiting');

    // اشتراكات الأجهزة
    const devicesRes = await fetch(`${base}/students/${uid}/devices?pageSize=20`, { headers });
    const devices = devicesRes.ok ? (await devicesRes.json()).documents || [] : [];

    let delivered = 0;
    for (const device of devices) {
      const deviceToken = str(device.fields?.token);
      if (!deviceToken) continue;
      const send = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: {
            token: deviceToken,
            notification: { title, body },
            data: { url: '/?tab=home' },
            webpush: {
              fcm_options: { link: '/?tab=home' },
              notification: { icon: '/brand/mobile-icon.png', tag: 'daily-reminder', dir: 'rtl', lang: 'ar' }
            }
          }
        })
      });
      if (send.ok) {
        delivered++;
      } else if (send.status === 404 || send.status === 410) {
        // توكن ميت: نشيله بدل ما نعيد المحاولة عليه كل يوم
        await fetch(`${base}/${device.name}`, { method: 'DELETE', headers });
      }
    }

    if (delivered > 0) {
      await fetch(`${base}/students/${uid}?updateMask.fieldPaths=reminder.lastSentOn`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          fields: { reminder: { mapValue: { fields: { ...reminder, lastSentOn: { stringValue: local.iso } } } } }
        })
      });
      sent.push({ uid, devices: delivered });
    } else {
      // مفيش جهاز اتسلّم: مفيش إعادة محاولة النهاردة، وبكرة فرصة جديدة
      skipped.push({ uid, reason: 'no-device' });
    }
  }

  return res.status(200).json({ ok: true, sent, skipped });
}
