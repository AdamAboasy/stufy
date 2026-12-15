// التحقق من Firebase ID token (RS256) بدون مكتبات: شهادات Google العامة + node:crypto
import { X509Certificate, createVerify } from 'node:crypto';

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface TokenHeader { alg?: string; kid?: string }
interface TokenPayload { aud?: string; iss?: string; sub?: string; exp?: number; iat?: number; email?: string }
type CertCache = { at: number; certs: Record<string, string> | null };

let certCache: CertCache = { at: 0, certs: null };

export type IdTokenResult = { ok: true; uid: string; email: string } | { ok: false; error: string };

const b64urlJson = <T>(part: string): T => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;

const loadCerts = async (fetchImpl: typeof fetch): Promise<Record<string, string>> => {
  if (certCache.certs && Date.now() - certCache.at < 3_600_000) return certCache.certs;
  const r = await fetchImpl(CERTS_URL);
  if (!r.ok) throw new Error('certs-unavailable');
  const certs = (await r.json()) as Record<string, string>;
  certCache = { at: Date.now(), certs };
  return certs;
};

export const verifyIdToken = async (
  token: unknown,
  projectId: string,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now()
): Promise<IdTokenResult> => {
  try {
    if (typeof token !== 'string' || token.split('.').length !== 3 || token.length > 5000) return { ok: false, error: 'bad-token' };
    const [h, p, s] = token.split('.');
    const header = b64urlJson<TokenHeader>(h);
    const payload = b64urlJson<TokenPayload>(p);
    if (header.alg !== 'RS256' || !header.kid) return { ok: false, error: 'bad-alg' };
    const certs = await loadCerts(fetchImpl);
    const pem = certs[header.kid];
    if (!pem) return { ok: false, error: 'unknown-key' };
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${h}.${p}`);
    const valid = verifier.verify(new X509Certificate(pem).publicKey, Buffer.from(s, 'base64url'));
    if (!valid) return { ok: false, error: 'bad-signature' };
    const sec = Math.floor(now / 1000);
    if (payload.aud !== projectId) return { ok: false, error: 'bad-audience' };
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return { ok: false, error: 'bad-issuer' };
    if (!payload.sub || typeof payload.sub !== 'string') return { ok: false, error: 'bad-subject' };
    if (typeof payload.exp !== 'number' || payload.exp <= sec) return { ok: false, error: 'expired' };
    if (typeof payload.iat !== 'number' || payload.iat > sec + 300) return { ok: false, error: 'bad-iat' };
    return { ok: true, uid: payload.sub, email: String(payload.email || '').toLowerCase() };
  } catch {
    return { ok: false, error: 'verify-failed' };
  }
};
