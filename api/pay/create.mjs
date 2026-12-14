import { priceFor, DURATIONS } from '../_lib/pricing.mjs';
import { serviceAccountFromEnv, fs, hex } from '../_lib/google.mjs';

const PHONE = /^01[0125][0-9]{8}$/;
const PLANS = ['Basic', 'Pro', 'Elite VIP', 'Elite'];

const json = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

const readBody = async req => {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  const body = await readBody(req);
  const plan = String(body.plan || '');
  const months = Number(body.months);
  const phone = String(body.phone || '').replace(/\s+/g, '');
  if (!PLANS.includes(plan) || !DURATIONS.includes(months)) return json(res, 400, { error: 'bad-plan' });
  if (!PHONE.test(phone)) return json(res, 400, { error: 'bad-phone' });
  const amount = priceFor(plan, months); // السعر دايماً من السيرفر
  if (!amount) return json(res, 400, { error: 'bad-plan' });

  const { PAYMOB_SECRET_KEY, PAYMOB_PUBLIC_KEY, PAYMOB_WALLET_INTEGRATION_ID, PAYMOB_CARD_INTEGRATION_ID, SITE_URL } = process.env;
  if (!PAYMOB_SECRET_KEY || !PAYMOB_PUBLIC_KEY || !PAYMOB_WALLET_INTEGRATION_ID) return json(res, 503, { error: 'not-configured' });

  const ref = hex(12);
  const secret = hex(16);
  const origin = (SITE_URL || `https://${req.headers.host}`).replace(/\/$/, '');
  const email = String(body.email || '').slice(0, 120) || 'student@example.com';
  const fullName = String(body.name || '').slice(0, 80) || 'Student';
  const [first, ...rest] = fullName.split(/\s+/);

  try {
    const db = fs(serviceAccountFromEnv());
    await db.create(`paymentOrders/${ref}`, {
      ref, secret, plan, months, amountEgp: amount, status: 'pending', createdAt: new Date().toISOString(),
      email, phone: phone.slice(0, 4) + '****' + phone.slice(-2)
    });

    const methods = [Number(PAYMOB_WALLET_INTEGRATION_ID)];
    if (PAYMOB_CARD_INTEGRATION_ID) methods.push(Number(PAYMOB_CARD_INTEGRATION_ID));
    const base = process.env.PAYMOB_BASE_URL || 'https://accept.paymob.com/v1/intention/';
    const r = await fetch(base, {
      method: 'POST',
      headers: { Authorization: `Token ${PAYMOB_SECRET_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amount * 100,
        currency: 'EGP',
        payment_methods: methods,
        items: [{ name: `Smart Study Planner ${plan} - ${months}m`, amount: amount * 100, description: `${plan} ${months} months`, quantity: 1 }],
        billing_data: { first_name: first || 'Student', last_name: rest.join(' ') || 'NA', email, phone_number: phone, country: 'EG', city: 'NA', street: 'NA', building: 'NA', floor: 'NA', apartment: 'NA' },
        special_reference: ref,
        extras: { ref },
        notification_url: `${origin}/api/pay/webhook`,
        redirection_url: `${origin}/?pay=${ref}&s=${secret}`
      })
    });
    if (!r.ok) return json(res, 502, { error: 'gateway' });
    const j = await r.json();
    if (!j.client_secret) return json(res, 502, { error: 'gateway' });
    const checkout = `https://eg.checkout.paymob.com/?publicKey=${encodeURIComponent(PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(j.client_secret)}`;
    return json(res, 200, { url: checkout, ref, secret, amount });
  } catch {
    return json(res, 500, { error: 'server' });
  }
}
