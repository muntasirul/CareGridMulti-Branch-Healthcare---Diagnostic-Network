import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Mayo Clinic–inspired authoritative clinical color architecture
        canvas: '#F5F6F8',
        surface: '#FFFFFF',
        subtle: '#EEF2F6',
        line: {
          DEFAULT: '#DCE1E7',
          strong: '#C4CCD6',
        },
        ink: {
          DEFAULT: '#14171A',
          secondary: '#3E4650',
          muted: '#686E78',
        },
        clinical: {
          50: '#EBF3FC',
          100: '#D6E7F9',
          200: '#B0CFF4',
          400: '#3B82D6',
          500: '#0057B8', // Mayo Clinic Action Blue
          600: '#0057B8',
          700: '#004494', // Hover / Pressed Blue
          800: '#012D61', // Deep Institutional Navy
          900: '#081B36', // Deepest Academic Navy
        },
        mayo: {
          blue: '#0057B8',
          navy: '#012D61',
          gold: '#FFC845',
          green: '#1B7F55',
          stone: '#F5F6F8',
        },
      },
      fontFamily: {
        serif: ['var(--font-serif)', 'Georgia', 'Cambria', 'Times New Roman', 'serif'],
        sans: ['var(--font-sans)', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['var(--font-mono)', 'IBM Plex Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        card: '16px',
      },
      boxShadow: {
        panel: '0 1px 2px 0 rgba(1, 45, 97, 0.04)',
        card: '0 2px 8px -2px rgba(1, 45, 97, 0.06), 0 1px 2px 0 rgba(1, 45, 97, 0.03)',
        popover: '0 12px 32px -6px rgba(1, 45, 97, 0.14), 0 2px 8px -2px rgba(1, 45, 97, 0.06)',
      },
    },
  },
  plugins: [],
};

export default config;
