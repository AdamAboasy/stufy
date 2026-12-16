/** @type {import('tailwindcss').Config} */
/** لون من متغيّر + شفافية.
 * Tailwind 3 مش بيعرف يحط شفافية على لون جاي من var()، فالشفافية بتتوه وكل
 * bg-xxx/20 وborder-xxx/40 بيطلعوا من غيرها. color-mix بتحل ده، ولما مفيش شفافية
 * (<alpha-value> = 1) الناتج هو اللون نفسه. */
const alpha = (name) => `color-mix(in oklab, var(${name}) calc(<alpha-value> * 100%), transparent)`;


module.exports = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', '../src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // الخط الشغال بييجي من متغيّر واحد (src/index.css: --font-app).
      // كده أي font-sans في الشاشات (وفي body في index.html) يتبع نفس الخط،
      // بدل ما يغلب عليه ويخلي الموقع يعرض خط النظام.
      fontFamily: {
        sans: ['var(--font-app)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      colors: {

      // أسماء shadcn الدلالية، كلها من متغيرات Maia نفسها (مفيش قيم منسوخة)
      background: alpha('--background'),
      foreground: alpha('--foreground'),
      card: { DEFAULT: alpha('--card'), foreground: alpha('--card-foreground') },
      popover: { DEFAULT: alpha('--popover'), foreground: alpha('--popover-foreground') },
      primary: { DEFAULT: alpha('--primary'), foreground: alpha('--primary-foreground') },
      secondary: { DEFAULT: alpha('--secondary'), foreground: alpha('--secondary-foreground') },
      muted: { DEFAULT: alpha('--muted'), foreground: alpha('--muted-foreground') },
      accent: { DEFAULT: alpha('--accent'), foreground: alpha('--accent-foreground') },
      destructive: { DEFAULT: alpha('--destructive'), foreground: alpha('--primary-foreground') },
      border: alpha('--border'),
      input: alpha('--input'),
      ring: alpha('--ring'),
      success: { DEFAULT: alpha('--success'), foreground: alpha('--success-foreground') },
      warning: { DEFAULT: alpha('--warning'), foreground: alpha('--warning-foreground') },
        // أبيض دافئ مريح للعين بدل #FFF/#F7F8FB البارد (2026-12-15)
        white: alpha('--background'),
        // سلّم ورقي دافئ للأسطح والبطاقات والحدود
        paper: {
          50: alpha('--background'),
          100: alpha('--muted'),
          200: alpha('--border'),
          300: alpha('--input'),
          400: alpha('--ring'),
        },
        // نفس المحايدات الدافئة على مفاتيح slate المستخدمة في الشاشات (الأسطح والحدود فقط)
        slate: {
          50: 'var(--muted)',
          100: alpha('--muted'),
          200: alpha('--border'),
          300: alpha('--input'),
          500: alpha('--muted-foreground'),
        },
        // الأسطح بأسماء ومعاني. الهيكس بيتكتب في :root في src/index.css مرة واحدة،
        // والقيم تحت هي نفس درجات الورق الدافئ فوق.
        surface: {
          DEFAULT: alpha('--surface'),
          raised: alpha('--surface-raised'),
          muted: alpha('--surface-muted')
        },
        line: alpha('--line'),
        ink: alpha('--ink'),
        brand: {
          navy: {
            950: '#070D1E',
            900: '#0A1128',
            800: '#0F1A3B',
            700: '#16234F',
            600: '#1E3067',
          },
          blue: {
            DEFAULT: alpha('--primary'),
            light: alpha('--chart-1'),
            dark: alpha('--primary'),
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
