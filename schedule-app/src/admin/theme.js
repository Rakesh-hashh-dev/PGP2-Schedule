// Same saved choice and same rule as the student app (see index.html).
const KEY = 'pgp2.theme';
const ORDER = ['light', 'dark', 'system'];

export function savedTheme() {
  try { const value = localStorage.getItem(KEY); return ORDER.includes(value) ? value : 'system'; } catch { return 'system'; }
}
export const nextTheme = theme => ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];

export function applyTheme(theme) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
}
export function saveTheme(theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* the choice just isn't remembered */ }
  applyTheme(theme);
}
export function followDeviceTheme() {
  applyTheme(savedTheme());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(savedTheme()));
}
