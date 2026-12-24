import palette from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        cairo: ['Cairo', 'sans-serif'],
        tajawal: ['Tajawal', 'sans-serif'],
      },
      // هوية ميثاق: الشرح والقواعد في docs/BRAND.md
      // لا تُستخدم ألوان Tailwind الخام في الشاشات، بل هذه الأدوار فقط (والرمادي slate للنصوص والحدود)
      colors: {
        // كحلي الشعار: الأزرار والروابط والقوائم والعناوين
        brand: {
          50: '#f1f5fb',
          100: '#dfe8f4',
          200: '#bfcfe5',
          300: '#93adcf',
          400: '#5f82b1',
          500: '#3d6397',
          600: '#26497c',
          700: '#1b3863',
          800: '#132b50',
          900: '#0c1f3c',
          950: '#071429',
        },
        // ذهبي الشعار: فوق الكحلي فقط، ولا يدل على حالة
        gold: {
          300: '#e8cd8a',
          400: '#d9b45f',
          500: '#c1973a',
        },
        // ألوان الحالات
        success: palette.emerald,
        warning: palette.amber,
        danger: palette.rose,
        info: palette.sky,
      },
      boxShadow: {
        'soft': '0 2px 10px rgba(0, 0, 0, 0.04), 0 1px 3px rgba(0, 0, 0, 0.02)',
        'card': '0 4px 20px -2px rgba(15, 23, 42, 0.06), 0 2px 6px -1px rgba(15, 23, 42, 0.04)',
        'modal': '0 20px 25px -5px rgba(15, 23, 42, 0.1), 0 8px 10px -6px rgba(15, 23, 42, 0.08)',
      }
    },
  },
  plugins: [],
}
