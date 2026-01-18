import { useColorScheme } from 'react-native'

export type ThemeColors = {
  background: string
  text: string
  muted: string
  card: string
  accent: string
  purple: string
  error: string
  border: string
}

export const lightColors: ThemeColors = {
  background: '#ffffff',
  text: '#111111',
  muted: '#6b7280',
  card: '#f9fafb',
  accent: '#0ea5e9',
  purple: '#7B3CFF',
  error: '#ef4444',
  border: '#e5e7eb',
}

export const darkColors: ThemeColors = {
  background: '#0f172a',
  text: '#ffffff',
  muted: '#9ca3af',
  card: '#111827',
  accent: '#22c55e',
  purple: '#9b7cff',
  error: '#f43f5e',
  border: '#1f2937',
}

export function useThemeColors(): ThemeColors {
  const scheme = useColorScheme()
  return scheme === 'dark' ? darkColors : lightColors
}
