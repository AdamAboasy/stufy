/** @type {import('next').NextConfig} */
export default {
  // المكوّنات بتتشارك من ../src، فNext لازم يترجم ملفات برّه مجلد التطبيق
  experimental: { externalDir: true },
  // شارة Next للتطوير مش جزء من الشاشة: بتظهر في اللقطات
  devIndicators: false,
  reactStrictMode: true
};
