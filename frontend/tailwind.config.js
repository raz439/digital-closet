import plugin from 'tailwindcss/plugin';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // Hover styles only apply with a mouse, so they don't stick after a tap.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      screens: { '3xl': '2200px' },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        serif: ['Cormorant Garamond', 'serif'],
      },
    },
  },
  plugins: [
    plugin(({ addVariant }) => {
      // Phones and tablets: controls shown on hover must always be visible.
      addVariant('touch', '@media (hover: none)');
      // Wide and tall enough for side-by-side panes (not a phone on its side).
      addVariant('pane', '@media (min-width: 768px) and (min-height: 600px)');
    }),
  ],
};
