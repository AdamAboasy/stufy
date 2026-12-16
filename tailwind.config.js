/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // الخط الشغال بييجي من متغيّر واحد (src/index.css: --font-app).
      // كده أي font-sans في الشاشات (وفي body في index.html) يتبع نفس الخط،
      // بدل ما يغلب عليه ويخلي الموقع يعرض خط النظام.
      fontFamily: {
        sans: ['var(--font-app)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {
        // أبيض دافئ مريح للعين بدل #FFF/#F7F8FB البارد (2026-12-15)
        white: 'var(--background)',
        // سلّم ورقي دافئ للأسطح والبطاقات والحدود
        paper: {
          50: 'var(--background)',
          100: 'var(--muted)',
          200: 'var(--border)',
          300: 'var(--input)',
          400: 'var(--ring)',
        },
        // نفس المحايدات الدافئة على مفاتيح slate المستخدمة في الشاشات (الأسطح والحدود فقط)
        slate: {
          50: 'var(--muted)',
          100: 'var(--muted)',
          200: 'var(--border)',
          300: 'var(--input)',
          500: 'var(--muted-foreground)',
        },
        // الأسطح بأسماء ومعاني. الهيكس بيتكتب في :root في src/index.css مرة واحدة،
        // والقيم تحت هي نفس درجات الورق الدافئ فوق.
        surface: {
          DEFAULT: 'var(--surface)',
          raised: 'var(--surface-raised)',
          muted: 'var(--surface-muted)'
        },
        line: 'var(--line)',
        ink: 'var(--ink)',
        brand: {
          navy: {
            950: '#070D1E',
            900: '#0A1128',
            800: '#0F1A3B',
            700: '#16234F',
            600: '#1E3067',
          },
          blue: {
            DEFAULT: 'var(--primary)',
            light: 'var(--chart-1)',
            dark: 'var(--primary)',
          },
          whatsapp: {
            DEFAULT: '#25D366',
            hover: '#20BA5A',
            dark: '#128C7E',
            deep: '#075E54',
          }
        }
      },
      borderRadius: {
        // Maia Large: كل الزوايا مشتقة من --radius (0.875rem)
        md: 'calc(var(--radius) - 0.375rem)',
        lg: 'calc(var(--radius) - 0.25rem)',
        xl: 'var(--radius)',
        '2xl': 'calc(var(--radius) + 0.25rem)',
        '3xl': 'calc(var(--radius) + 0.5rem)',
      },
      boxShadow: {
        // ظلال ارتفاع هادئة على خلفية بيضاء (R-12): لا توهج ملوّن (R-13)
        'panel': '0 1px 2px 0 rgb(15 23 42 / 0.05)',
        'card': '0 4px 12px -6px rgb(15 23 42 / 0.12)',
      },
      animation: {
        'spin-slow': 'spin 12s linear infinite',
      },
      keyframes: {},
    },
  },
  plugins: [],
}
