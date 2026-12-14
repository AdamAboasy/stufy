import { timingSafeEqual } from 'node:crypto';
import { serviceAccountFromEnv, fs } from '../_lib/google.mjs';

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

const same = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

export default async function handler(req, res) {
  const url = new URL(req.url || '', 'http://x');
  const ref = url.searchParams.get('ref') || '';
  const s = url.searchParams.get('s') || '';
  if (!/^[0-9a-f]{24}$/.test(ref) || !/^[0-9a-f]{32}$/.test(s)) return json(res, 400, { error: 'bad-request' });
  try {
    const order = await fs(serviceAccountFromEnv()).get(`paymentOrders/${ref}`);
    if (!order || !same(order.secret, s)) return json(res, 404, { error: 'not-found' });
    return json(res, 200, {
      status: order.status,
      plan: order.plan,
      months: order.months,
      amount: order.amountEgp,
      ...(order.status === 'paid' ? { code: order.code } : {})
    });
  } catch {
    return json(res, 500, { error: 'server' });
  }
}
