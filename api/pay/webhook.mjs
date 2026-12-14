import { serviceAccountFromEnv, fs } from '../_lib/google.mjs';
import { verifyHmac, refFromCallback } from '../_lib/paymob.mjs';
import { buildFulfilWrites } from '../_lib/fulfil.mjs';

const readBody = async req => {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
};

const reply = (res, status, text) => { res.statusCode = status; res.end(text); };

export default async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, 'method');
  const body = await readBody(req);
  const url = new URL(req.url || '', 'http://x');
  const hmac = url.searchParams.get('hmac') || '';
  const obj = body?.obj;
  if (body?.type !== 'TRANSACTION' || !obj) return reply(res, 200, 'ignored');
  if (!verifyHmac(obj, hmac, process.env.PAYMOB_HMAC_SECRET)) return reply(res, 401, 'bad-hmac');

  const ref = refFromCallback(obj);
  if (!ref || !/^[0-9a-f]{24}$/.test(ref)) return reply(res, 200, 'no-order');
  try {
    const db = fs(serviceAccountFromEnv());
    await db.transact(`paymentOrders/${ref}`, order => buildFulfilWrites({ order, txn: obj, ref, name: db.name }));
    return reply(res, 200, 'ok');
  } catch {
    return reply(res, 500, 'retry'); // Paymob بيعيد المحاولة
  }
}
