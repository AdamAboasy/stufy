/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // الأسطح بأسماء ومعاني. الهيكس بيتكتب في :root في src/index.css مرة واحدة،
        // و`white` رجع أبيض حقيقي #FFFFFF بدل ما يكون هو نفسه الخلفية.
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
            DEFAULT: '#2563EB',
            light: '#38BDF8',
            dark: '#1D4ED8',
          },
          whatsapp: {
            DEFAULT: '#25D366',
            hover: '#20BA5A',
            dark: '#128C7E',
            deep: '#075E54',
          }
        }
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
