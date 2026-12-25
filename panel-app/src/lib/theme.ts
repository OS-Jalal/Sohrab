export type Theme = 'auto' | 'light' | 'dark';
export const theme = (): Theme => (localStorage.getItem('sohrab-theme') as Theme) || 'auto';
export function applyTheme(value: Theme = theme()): void {
  localStorage.setItem('sohrab-theme', value);
  if (value === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
}
