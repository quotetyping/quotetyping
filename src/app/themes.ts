export interface Theme {
  id: string;
  light: boolean;
  colors: [string, string, string, string];
}

export const THEMES: Theme[] = [
  { id: 'coffee', light: false, colors: ['#2a211c', '#d4a373', '#f2e6da', '#e76f51'] },
  { id: 'dark', light: false, colors: ['#22272e', '#559cf5', '#cdd9e5', '#e5534b'] },
  { id: 'light', light: true, colors: ['#f6f8fa', '#0969da', '#1f2328', '#cf222e'] },
  { id: 'midnight', light: false, colors: ['#0d1117', '#a371f7', '#e6edf3', '#f85149'] },
  { id: 'forest', light: false, colors: ['#1e2a22', '#7bc47f', '#dcebe0', '#e06c5a'] },
  { id: 'sunset', light: false, colors: ['#2b1d2f', '#ff8c5a', '#f5e6f2', '#ff5c7a'] },
  { id: 'paper', light: true, colors: ['#f4ecd8', '#a0591a', '#2e271b', '#c0392b'] },
  { id: 'mono', light: false, colors: ['#1a1a1a', '#f2f2f2', '#f2f2f2', '#ff5555'] },
  { id: 'ocean', light: false, colors: ['#0f2233', '#3fc1c9', '#e1eef8', '#ff6b6b'] },
  { id: 'neon', light: false, colors: ['#0b0b14', '#00e5ff', '#f0f0ff', '#ff2e88'] },
];

export const DEFAULT_THEME = 'coffee';
