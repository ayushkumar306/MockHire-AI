/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surface: '#070A12',
        'surface-container-low': '#0B101E',
        'surface-container': '#0F1626',
        'surface-container-high': '#161F35',
        'surface-container-highest': '#1E293B',
        'on-surface': '#F8FAFC',
        'on-surface-variant': '#94A3B8',
        'on-surface-muted': '#64748B',
        outline: '#1E293B',
        'outline-variant': '#334155',
        primary: '#4F46E5',
        'primary-bright': '#6366F1',
        'on-primary': '#FFFFFF',
        'primary-container': '#1E1B4B',
        'on-primary-container': '#E0E7FF',
        secondary: '#A855F7',
        'on-secondary': '#070A12',
        'secondary-container': '#2E1065',
        'on-secondary-container': '#F3E8FF',
        success: '#10B981',
        'on-success': '#022C22',
        'success-container': '#064E3B',
        'on-success-container': '#A7F3D0',
        warning: '#F59E0B',
        'on-warning': '#451A03',
        'warning-container': '#451A03',
        'on-warning-container': '#FDE68A',
        error: '#EF4444',
        'on-error': '#3C0909',
        'error-container': '#450A0A',
        'on-error-container': '#FECACA'
      },
      borderRadius: {
        sm: '4px',
        DEFAULT: '6px',
        md: '8px',
        lg: '12px',
        pane: '14px',
        xl: '16px',
        full: '9999px'
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '12px',
        'gutter-lg': '16px',
        'gutter-xl': '24px'
      },
      fontFamily: {
        headline: ['"Inter"', 'sans-serif'],
        body: ['"Inter"', 'sans-serif'],
        label: ['"Inter"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Fira Code', 'ui-monospace', 'SFMono-Regular', 'monospace']
      }
    }
  },
  plugins: []
};
