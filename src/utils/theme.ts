export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'shomali_mall_theme_v1';

export function resolveInitialTheme(
  storedValue: string | null | undefined,
  prefersDark = false
): ThemeMode {
  if (storedValue === 'dark') return 'dark';
  if (storedValue === 'light') return 'light';
  return prefersDark ? 'dark' : 'light';
}

export function toggleThemeMode(current: ThemeMode): ThemeMode {
  return current === 'dark' ? 'light' : 'dark';
}

export function getThemeToggleAriaLabel(current: ThemeMode): string {
  return current === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن';
}

export function getThemeShortLabel(current: ThemeMode): string {
  return current === 'dark' ? 'فاتح' : 'داكن';
}

export function getThemeMetaColor(current: ThemeMode): string {
  return current === 'dark' ? '#0B1120' : '#1D63D8';
}
