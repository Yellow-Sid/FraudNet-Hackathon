/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        base:    '#0f1117',
        card:    '#1a1d27',
        border:  '#2d3148',
        accent:  '#6366f1',
        danger:  '#ef4444',
        warning: '#f59e0b',
        safe:    '#2dd4bf',
        'text-primary':   '#f1f5f9',
        'text-secondary': '#94a3b8',
      },
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      animation: {
        'pulse-dot':   'pulseDot 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'slide-in':    'slideIn 0.3s ease-out',
        'fade-in':     'fadeIn 0.4s ease-out',
        'glow-red':    'glowRed 1.5s ease-in-out infinite',
      },
      keyframes: {
        pulseDot: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%':      { opacity: '0.4', transform: 'scale(0.85)' },
        },
        slideIn: {
          from: { opacity: '0', transform: 'translateY(-8px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        glowRed: {
          '0%, 100%': { boxShadow: '0 0 4px #ef4444' },
          '50%':      { boxShadow: '0 0 12px #ef4444, 0 0 20px #ef444440' },
        },
      },
    },
  },
  plugins: [],
}
