/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Manrope', 'Inter', 'system-ui', 'sans-serif'], mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'] },
      colors: {
        night: { 950: '#050B18', 900: '#0A1428', 800: '#0F1D38', 700: '#16284B', 600: '#1F3560' },
        aero: { 300: '#8DB8FF', 400: '#5C98FF', 500: '#2F7BFF', 600: '#1B63E6' },
        cyan: { 300: '#7FE7F2', 400: '#3DD6E6' },
        haze: { 100: '#EEF2F8', 200: '#D7DEEA', 300: '#AEB9CC', 400: '#8592AA', 500: '#5E6A82' },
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
