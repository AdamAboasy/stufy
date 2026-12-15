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
  }
});
