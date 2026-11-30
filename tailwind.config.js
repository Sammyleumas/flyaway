/** @type {import('tailwindcss').Config} */
// Palette is driven by CSS variables (src/index.css): light by default, `.theme-dark` for navy surfaces
// (header, hero, footer). Legacy token names (night/haze/white) keep working in both schemes.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Manrope', 'Inter', 'system-ui', 'sans-serif'], mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'] },
      colors: {
        white: v('fg'),            // primary foreground (navy on light, white on dark)
        snow: '#ffffff',           // literal white (text on blue buttons)
        night: { 950: v('bg'), 900: v('card'), 800: v('field'), 700: v('raised'), 600: v('raised2') },
        haze: { 100: v('fg-1'), 200: v('fg-2'), 300: v('fg-3'), 400: v('fg-4'), 500: v('fg-5') },
        aero: { 300: v('link'), 400: '#4C8DFF', 500: '#1F6FEB', 600: '#1659C7' },
        cyan: { 300: v('accent'), 400: v('accent-strong') },
        navy: { 950: '#050E22', 900: '#0A1A3A', 800: '#10244D', 700: '#17306A' },
        ink: { 900: '#0B1B3A', 700: '#2B3A55', 600: '#475569', 500: '#64748B', 400: '#94A3B8' },
        line: '#E3E9F2',
      },
      keyframes: {
        rise: { '0%': { opacity: 0, transform: 'translateY(6px)' }, '100%': { opacity: 1, transform: 'none' } },
        shimmer: { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
        fly: { '0%': { transform: 'translateX(-10%)' }, '100%': { transform: 'translateX(110%)' } },
      },
      animation: { rise: 'rise .45s ease-out both', shimmer: 'shimmer 1.4s linear infinite', fly: 'fly 1.6s ease-in-out infinite' },
    },
  },
  plugins: [],
};
