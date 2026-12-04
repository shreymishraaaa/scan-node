/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#102033',
        brand: '#126c68',
        mist: '#eff7f6',
      },
    },
  },
  plugins: [],
};
