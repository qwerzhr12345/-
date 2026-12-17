/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#05080e',
          900: '#080d16',
          850: '#0b1220',
          800: '#101a2c',
          700: '#18253a',
        },
        line: '#263750',
        accent: '#5eead4',
        danger: '#ff4d5e',
        warning: '#fbbf24',
        lowrisk: '#22d3ee',
        safe: '#4ade80',
      },
      fontFamily: {
        sans: [
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Noto Sans SC"',
          'system-ui',
          'sans-serif',
        ],
        mono: ['"SFMono-Regular"', 'Consolas', '"Liberation Mono"', 'monospace'],
      },
      boxShadow: {
        panel: '0 24px 70px -32px rgba(0, 0, 0, 0.9)',
        primary: '0 16px 50px -18px rgba(94, 234, 212, 0.55)',
        danger: '0 0 0 1px rgba(255, 77, 94, 0.35), 0 0 36px -8px rgba(255, 77, 94, 0.55)',
      },
      keyframes: {
        'scan-line': {
          '0%': { transform: 'translateY(-10%)', opacity: '0' },
          '15%': { opacity: '0.7' },
          '85%': { opacity: '0.7' },
          '100%': { transform: 'translateY(1000%)', opacity: '0' },
        },
        'soft-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
      },
      animation: {
        'scan-line': 'scan-line 4.5s linear infinite',
        'soft-pulse': 'soft-pulse 1.8s ease-in-out infinite',
        shimmer: 'shimmer 2.4s linear infinite',
      },
    },
  },
  plugins: [],
};
