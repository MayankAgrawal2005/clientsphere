import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#07090e',
        charcoal: '#0d111a',
        graphite: '#141a26',
        emeraldAccent: '#10b981',
        violetAccent: '#8b5cf6',
        cyanAccent: '#06b6d4',
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
