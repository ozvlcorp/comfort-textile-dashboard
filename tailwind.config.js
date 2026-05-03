/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#faf8f5',
          100: '#f5f0e8',
          200: '#ede4d4',
          300: '#dfd1b8',
          400: '#cdb896',
          500: '#bda07a',
        },
        clay: {
          400: '#c4896a',
          500: '#b5714e',
          600: '#9a5d3d',
          700: '#7d4a2f',
        },
        charcoal: {
          700: '#3d3530',
          800: '#2a2420',
          900: '#1a1614',
        },
        sage: {
          400: '#8fa68c',
          500: '#7a9177',
        },
      },
      fontFamily: {
        display: ['"Playfair Display"', 'Georgia', 'serif'],
        body: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      backgroundImage: {
        'fabric': "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect width='4' height='4' fill='%23f5f0e8'/%3E%3Cpath d='M0 0h1v1H0zm2 2h1v1H2z' fill='%23ede4d4' opacity='0.6'/%3E%3C/svg%3E\")",
      },
    },
  },
  plugins: [],
}
