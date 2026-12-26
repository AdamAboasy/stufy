/** @type {import('next').NextConfig} */
export default {
  // المكوّنات بتتشارك من ../src، فNext لازم يترجم ملفات برّه مجلد التطبيق
  experimental: { externalDir: true },
  // شارة Next للتطوير مش جزء من الشاشة: بتظهر في اللقطات
  devIndicators: false,
  // سيرفر التطوير بيتفتح على localhost أو 127.0.0.1 حسب الحالة
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  reactStrictMode: true,
  async headers() {
    // نفس باقة الأمان بتاعة التطبيق الرئيسي (vercel.json): المعاينة العامة
    // لتطبيق next-app كانت من غير أي هيدرز — nosniff/XFO/HSTS/CSP…
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      // CSP **مفروض** مش report-only: مع Report-Only كانت السياسة مجرد توصية.
      // سكريبتات Next نفسها (بيانات الرحلة) بتتحقن inline، فـscript-src
      // محتاجة 'unsafe-inline' هنا — الباقي مقفول بالكامل.
      {
        key: 'Content-Security-Policy',
        value:
          "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; script-src-attr 'none'; worker-src 'self' blob:; manifest-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://www.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googletagmanager.com https://*.google-analytics.com https://analytics.google.com; frame-src https://*.firebaseapp.com https://www.google.com/recaptcha/ https://recaptcha.google.com"
      }
    ];
    return [
      { source: '/(.*)', headers: security },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] }
    ];
  }
};
