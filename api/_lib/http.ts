// أنواع صغيرة للطلب والرد في دوال Vercel، بدل ما نعتمد على حزمة كاملة.
// بنوصف اللي بنستخدمه بس، عشان النوع يبقى صادق مش `any`.

export interface ApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): unknown;
}

export const bearer = (headers: ApiRequest['headers']): string => {
  const raw = headers.authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return String(value || '').replace(/^Bearer\s+/i, '');
};

export const isPost = (req: ApiRequest): boolean => req.method === 'POST';
