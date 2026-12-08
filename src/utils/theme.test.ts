import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getThemeMetaColor,
  getThemeShortLabel,
  getThemeToggleAriaLabel,
  resolveInitialTheme,
  toggleThemeMode,
} from './theme';

test('resolveInitialTheme respects valid stored preference', () => {
  assert.equal(resolveInitialTheme('dark', false), 'dark');
  assert.equal(resolveInitialTheme('light', true), 'light');
});

test('resolveInitialTheme falls back cleanly when stored value is missing or invalid', () => {
  assert.equal(resolveInitialTheme(null, false), 'light');
  assert.equal(resolveInitialTheme(undefined, true), 'dark');
  assert.equal(resolveInitialTheme('invalid', false), 'light');
});

test('toggleThemeMode switches between light and dark', () => {
  assert.equal(toggleThemeMode('light'), 'dark');
  assert.equal(toggleThemeMode('dark'), 'light');
});

test('Arabic theme labels and meta theme-color match active mode', () => {
  assert.equal(getThemeShortLabel('light'), 'داكن');
  assert.equal(getThemeShortLabel('dark'), 'فاتح');
  assert.equal(getThemeToggleAriaLabel('light'), 'التبديل إلى الوضع الداكن');
  assert.equal(getThemeToggleAriaLabel('dark'), 'التبديل إلى الوضع الفاتح');
  assert.equal(getThemeMetaColor('light'), '#1D63D8');
  assert.equal(getThemeMetaColor('dark'), '#0B1120');
});
