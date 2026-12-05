/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./client/index.html', './client/src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#dbe6ff',
          200: '#bfd3ff',
          300: '#93b4ff',
          400: '#608cff',
          500: '#3b66f5',
          600: '#2549e0',
          700: '#1d39b8',
          800: '#1e3a8a',
          900: '#152a63',
          950: '#0a1330',
        },
        ink: {
          50: '#f6f7fb',
          100: '#eceef6',
          200: '#d5d9e8',
          300: '#b0b7cf',
          400: '#7f8aad',
          500: '#5b668c',
          600: '#444e70',
          700: '#333c58',
          800: '#232a40',
          900: '#151a2b',
          950: '#0b0f1c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,.04), 0 12px 32px -16px rgba(15,23,42,.20)',
        lift: '0 24px 48px -20px rgba(15,23,42,.32)',
        glass: '0 8px 32px -12px rgba(15,23,42,.18), inset 0 1px 0 rgba(255,255,255,.5)',
        'glass-dark': '0 8px 32px -12px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08)',
        glow: '0 0 0 1px rgba(249,115,22,.30), 0 18px 44px -14px rgba(249,115,22,.45)',
        'glow-brand': '0 0 0 1px rgba(59,102,245,.30), 0 18px 44px -14px rgba(59,102,245,.45)',
      },
      backgroundImage: {
        'gradient-brand': 'linear-gradient(135deg,#1e3a8a 0%,#2549e0 55%,#3b66f5 100%)',
        'gradient-accent': 'linear-gradient(135deg,#f97316 0%,#fb923c 100%)',
        'gradient-text': 'linear-gradient(135deg,#fb923c 0%,#f97316 50%,#ea580c 100%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        marquee: { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-50%)' } },
        gradient: {
          '0%,100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        mesh: {
          '0%,100%': { transform: 'translate(0,0) scale(1)' },
          '33%': { transform: 'translate(4%,-3%) scale(1.08)' },
          '66%': { transform: 'translate(-3%,4%) scale(0.95)' },
        },
        aurora: {
          '0%,100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        'spin-slow': { to: { transform: 'rotate(360deg)' } },
        'ping-slow': {
          '0%': { transform: 'scale(1)', opacity: '0.6' },
          '80%,100%': { transform: 'scale(2.2)', opacity: '0' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(.9)', opacity: '.7' },
          '70%': { transform: 'scale(1.3)', opacity: '0' },
          '100%': { opacity: '0' },
        },
      },
      animation: {
        'fade-up': 'fade-up .6s cubic-bezier(.16,1,.3,1) both',
        'fade-in': 'fade-in .5s ease both',
        'scale-in': 'scale-in .35s cubic-bezier(.16,1,.3,1) both',
        float: 'float 7s ease-in-out infinite',
        shimmer: 'shimmer 1.6s infinite',
        marquee: 'marquee 32s linear infinite',
        gradient: 'gradient 8s ease infinite',
        mesh: 'mesh 22s ease-in-out infinite',
        aurora: 'aurora 12s ease infinite',
        'spin-slow': 'spin-slow 18s linear infinite',
        'ping-slow': 'ping-slow 2.4s cubic-bezier(0,0,.2,1) infinite',
        'pulse-ring': 'pulse-ring 2s cubic-bezier(.4,0,.6,1) infinite',
      },
    },
  },
  plugins: [],
};