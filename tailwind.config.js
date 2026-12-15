export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0A1F44', 700: '#102A5C' },
        royal: { DEFAULT: '#1E4ED8', 600: '#1A44BD' },
        gold: { DEFAULT: '#D4A017', 600: '#B8890F' },
        mist: '#F3F5F9'
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'sans-serif'] }
    }
  },
  plugins: []
}
