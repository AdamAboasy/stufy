/** @type {import('next').NextConfig} */
export default {
  // المكوّنات بتتشارك من ../src، فNext لازم يترجم ملفات برّه مجلد التطبيق
  experimental: { externalDir: true },
  // شارة Next للتطوير مش جزء من الشاشة: بتظهر في اللقطات
  devIndicators: false,
  // سيرفر التطوير بيتفتح على localhost أو 127.0.0.1 حسب الحالة
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  reactStrictMode: true
};
