/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Calm teal: the app's main colour.
        brand: {
          50: '#effaf8', 100: '#d5f2ed', 200: '#ace4db', 300: '#77cfc2', 400: '#41b2a3',
          500: '#21978a', 600: '#167a71', 700: '#14635c', 800: '#134f4a', 900: '#12413e', 950: '#072624',
        },
        // Neutrals: warm "paper" greys in light mode, soft ink in dark mode.
        // (Overrides Tailwind's slate, so every screen picks up the new tone.)
        slate: {
          50: '#f8f7f4', 100: '#f0eee9', 200: '#e4e1da', 300: '#d0ccc3', 400: '#9f9a90',
          500: '#757068', 600: '#57534c', 700: '#3d3a35', 800: '#272a30', 900: '#1b1d22', 950: '#111317',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', '"IBM Plex Sans Arabic"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', '"Geeza Pro"', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(17,19,23,.04), 0 4px 16px -4px rgba(17,19,23,.08)',
        lift: '0 2px 4px rgba(17,19,23,.05), 0 12px 32px -8px rgba(17,19,23,.16)',
      },
      keyframes: {
        shake: { '0%,100%': { transform: 'translateX(0)' }, '25%': { transform: 'translateX(-8px)' }, '75%': { transform: 'translateX(8px)' } },
        rise: { '0%': { opacity: '0', transform: 'translateY(6px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
        pop: { '0%': { transform: 'scale(.92)' }, '60%': { transform: 'scale(1.04)' }, '100%': { transform: 'scale(1)' } },
      },
      animation: { rise: 'rise .25s ease-out both', pop: 'pop .35s ease-out both' },
      spacing: {
        'safe-t': 'env(safe-area-inset-top)',
        'safe-b': 'env(safe-area-inset-bottom)',
      },
    },
  },
  plugins: [],
};
