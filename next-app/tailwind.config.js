/** نفس ثيم التطبيق الحالي، من غير أي نسخة تانية منه. */
import base from '../tailwind.config.js';

export default {
  ...base,
  content: ['../src/**/*.{ts,tsx}', './app/**/*.{ts,tsx}']
};
