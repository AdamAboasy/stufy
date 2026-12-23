import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * سطرين وهميين لـ`api/` في التطوير بس.
 *
 * `vite dev` مش بيقدّم دوال Vercel، فلما الطالب يخلّص خطوة التسجيل الرابعة
 * النداء على `/api/verify-captcha` و`/api/register-notify` بيرجع 404.
 * الـplugin ده بيرد عليهم برد ثابت، وبس لما VITE_FIREBASE_EMULATOR=1،
 * أي إننا على المحاكي. في الإنتاج الملف ده مالوش أي تأثير:
 * الشروط بتفشل، والطلب بيكمّل لدوال Vercel الحقيقية زي ما هو.
 */
const emulatorApiStub = (): Plugin => ({
  name: 'dev-emulator-api-stub',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (process.env.VITE_FIREBASE_EMULATOR !== '1') return next();
      const url = (req.url || '').split('?')[0];
      const answer = (body: unknown) => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(body));
      };
      if (url === '/api/verify-captcha') return answer({ ok: true, skipped: true, dev: true });
      if (url === '/api/register-notify') return answer({ ok: true, dev: true });
      return next();
    });
  }
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), emulatorApiStub()],
  server: {
    port: 5173,
    host: true,
    // Allow the sandbox preview hosts (e.g. 5173-xxxx.e2b.app) to load the app
    allowedHosts: true
  },
  build: {
    rollupOptions: {
      output: {
        /**
         * تقطيع مكتبات التخزين لكروت مستقلة عن كود التطبيق.
         * الـ`index` الوحيدة كانت ≈980 كيلو (تحذير Vite نفسه)؛ المكتبات دلوقتي
         * بقت كروت بـhash ثابت بين النشرات — الطالب المتكرر بينزّل كود التطبيق
         * بس، والتحميل بقى متوازي كمان. مفيش تغيير في السلوك: نفس الوحدات
         * بالحرف، بس موزّعة.
         */
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(@firebase|firebase)\//.test(id)) return 'vendor-firebase';
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'vendor-react';
          if (id.includes('@tanstack')) return 'vendor-query';
          return undefined;
        }
      }
    }
  }
});
