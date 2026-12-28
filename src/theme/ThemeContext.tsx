import React, { createContext, useContext } from 'react';
import { Platform } from 'react-native';

export type AppThemeMode = 'light' | 'dark';

const MONO = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
}) as string;

export interface ThemePalette {
  mode: AppThemeMode;
  bg: string;
  surface: string;
  surfaceMuted: string;
  segmentBg: string;
  border: string;
  borderStrong: string;
  ink: string;
  inkSoft: string;
  muted: string;
  blue: string;
  blueSoft: string;
  orange: string;
  orangeBorder: string;
  orangeSoft: string;
  green: string;
  greenBorder: string;
  greenSoft: string;
  red: string;
  redBorder: string;
  redSoft: string;
  yellow: string;
  yellowSoft: string;
  mono: string;
}

export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  bg: '#f8f8f6',
  surface: '#ffffff',
  surfaceMuted: '#f1f1ed',
  segmentBg: '#eaeae4',
  border: '#e5e5df',
  borderStrong: '#d4d4cc',
  ink: '#111214',
  inkSoft: '#363632',
  muted: '#767670',
  blue: '#0071e3',
  blueSoft: 'rgba(0, 113, 227, 0.10)',
  orange: '#ea580c',
  orangeBorder: '#fed7aa',
  orangeSoft: '#fff7ed',
  green: '#16a34a',
  greenBorder: '#bbf7d0',
  greenSoft: '#f0fdf4',
  red: '#dc2626',
  redBorder: '#fecaca',
  redSoft: '#fef2f2',
  yellow: '#facc15',
  yellowSoft: '#fefce8',
  mono: MONO,
};

export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  bg: '#000000',
  surface: '#0f1117',
  surfaceMuted: '#171a23',
  segmentBg: '#161922',
  border: '#1f2430',
  borderStrong: '#2e3545',
  ink: '#f4f6fa',
  inkSoft: '#d0d5e2',
  muted: '#848d9f',
  blue: '#22d3ee',
  blueSoft: 'rgba(34, 211, 238, 0.14)',
  orange: '#fb923c',
  orangeBorder: 'rgba(251, 146, 60, 0.35)',
  orangeSoft: 'rgba(251, 146, 60, 0.14)',
  green: '#22c55e',
  greenBorder: 'rgba(34, 197, 94, 0.35)',
  greenSoft: 'rgba(34, 197, 94, 0.14)',
  red: '#f87171',
  redBorder: 'rgba(248, 113, 113, 0.35)',
  redSoft: 'rgba(248, 113, 113, 0.14)',
  yellow: '#facc15',
  yellowSoft: 'rgba(250, 204, 21, 0.12)',
  mono: MONO,
};

const ThemeContext = createContext<ThemePalette>(LIGHT_THEME);

export const ThemeProvider = ThemeContext.Provider;

export function useTheme(): ThemePalette {
  return useContext(ThemeContext);
}
