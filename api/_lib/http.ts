// أنواع صغيرة للطلب والرد في دوال Vercel، بدل ما نعتمد على حزمة كاملة.
// بنوصف اللي بنستخدمه بس، عشان النوع يبقى صادق مش `any`.

export interface ApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
  /** Vercel بيحلل الـquery string给我们 */
  query?: Record<string, string | string[] | undefined>;
  /** الرابط كامل — بديل لو الـquery مش موجود */
  url?: string;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): unknown;
  /** اختياري: مش كل بيئة بتفرضه */
  setHeader?(name: string, value: string): unknown;
}

export const bearer = (headers: ApiRequest['headers']): string => {
  const raw = headers.authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || '').replace(/^Bearer\s+/i, '');
};

export const isPost = (req: ApiRequest): boolean => req.method === 'POST';

/**
 * قيمة واحدة من الـquery string (من `req.query` أو من `req.url` لو الأول
 * مش موجود). بترجّع سلسلة فاضية لو الحقل مش موجود.
 */
export const queryValue = (req: ApiRequest, name: string): string => {
  const fromQuery = req.query?.[name];
  const raw = Array.isArray(fromQuery) ? fromQuery[0] : fromQuery;
  if (typeof raw === 'string' && raw) return raw;
  const url = String(req.url ?? '');
  const index = url.indexOf('?');
  if (index < 0) return '';
  for (const part of url.slice(index + 1).split('&')) {
    const [key, value = ''] = part.split('=');
    if (decodeURIComponent(key) !== name) continue;
    try {
      return decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      return value;
    }
  }
  return '';
};
