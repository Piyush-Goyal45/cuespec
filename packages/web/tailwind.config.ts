import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      borderRadius: { none: '0px' },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        border: 'var(--border)',
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        muted: 'var(--muted)',
        'muted-foreground': 'var(--muted-foreground)',
        primary: 'var(--primary)',
        'primary-foreground': 'var(--primary-foreground)',
        surface: 'var(--surface)',
        bar: 'var(--bar)',
        'field-border': 'var(--field-border)',
        'field-border-strong': 'var(--field-border-strong)',
        picked: 'var(--picked)',
        faint: 'var(--faint)',
        check: 'var(--check)',
        warn: 'var(--warn)',
        'warn-hover': 'var(--warn-hover)',
        'warn-text': 'var(--warn-text)',
        info: 'var(--info)',
        'danger-text': 'var(--danger-text)',
        'on-mark': 'var(--on-mark)',
      },
    },
  },
  plugins: [animate],
} satisfies Config;
