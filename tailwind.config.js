/** @type {import('tailwindcss').Config} */
module.exports = {
  // NativeWind v4 preset adds React Native–compatible Tailwind utilities.
  // It replaces non-applicable web utilities (e.g. hover:) with RN equivalents.
  presets: [require('nativewind/preset')],
  content: [
    './app/**/*.{js,jsx,ts,tsx}',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {},
  },
  plugins: [],
};
