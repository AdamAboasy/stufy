// Firestore عبر REST بحساب خدمة (service account) — من غير أي مكتبات خارجية.
import { createSign, randomBytes } from 'node:crypto';

const b64u = b => Buffer.from(b).toString('base64url');

export const serviceAccountFromEnv = () => {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  const sa = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  if (!sa.client_email || !sa.private_key) throw new Error('bad service account');
  return sa;
};

export const signJwt = (sa, now = Math.floor(Date.now() / 1000)) => {
  const header = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64u(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const sig = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(sa.private_key);
  return `${header}.${claims}.${b64u(sig)}`;
};

let cached = null;
export const accessToken = async sa => {
  if (cached && cached.exp > Date.now() + 60000) return cached.token;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signJwt(sa) })
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3000) * 1000 };
  return cached.token;
};

// ---- ترميز/فك ترميز قيم Firestore (البسيطة بس اللي بنستخدمها) ----
export const enc = v => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  throw new Error('unsupported value');
};
export const encFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)]));
export const dec = v => {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  return null;
};
export const decFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));

export const fs = sa => {
  const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
  const name = path => `projects/${sa.project_id}/databases/(default)/documents/${path}`;
  const call = async (url, init = {}) => {
    const token = await accessToken(sa);
    const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
    return res;
  };
  return {
    name,
    async get(path) {
      const res = await call(`${base}/${path}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`get ${res.status}`);
      return decFields((await res.json()).fields);
    },
    /** إنشاء مستند جديد؛ بيفشل (409) لو موجود */
    async create(path, data) {
      const parts = path.split('/');
      const id = parts.pop();
      const res = await call(`${base}/${parts.join('/')}?documentId=${encodeURIComponent(id)}`, {
        method: 'POST', body: JSON.stringify({ fields: encFields(data) })
      });
      if (!res.ok) throw new Error(`create ${res.status}`);
    },
    async update(path, data) {
      const mask = Object.keys(data).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
      const res = await call(`${base}/${path}?${mask}&currentDocument.exists=true`, { method: 'PATCH', body: JSON.stringify({ fields: encFields(data) }) });
      if (!res.ok) throw new Error(`update ${res.status}`);
    },
    /** معاملة: بتقرا الطلب، وتنفّذ writes(order) لو رجّعت مصفوفة، كله ذرّي */
    async transact(orderPath, decide) {
      const bt = await call(`${base}:beginTransaction`, { method: 'POST', body: JSON.stringify({ options: { readWrite: {} } }) });
      if (!bt.ok) throw new Error(`begin ${bt.status}`);
      const { transaction } = await bt.json();
      const rollback = () => call(`${base}:rollback`, { method: 'POST', body: JSON.stringify({ transaction }) }).catch(() => {});
      try {
        const g = await call(`${base}/${orderPath}?transaction=${encodeURIComponent(transaction)}`);
        const order = g.status === 404 ? null : g.ok ? decFields((await g.json()).fields) : (() => { throw new Error(`txget ${g.status}`); })();
        const writes = decide(order);
        if (!writes || writes.length === 0) { await rollback(); return { order, committed: false }; }
        const c = await call(`${base}:commit`, { method: 'POST', body: JSON.stringify({ transaction, writes }) });
        if (!c.ok) throw new Error(`commit ${c.status}`);
        return { order, committed: true };
      } catch (e) {
        await rollback();
        throw e;
      }
    }
  };
};

export const hex = n => randomBytes(n).toString('hex');
