import type { Settings } from './settings';

export function applySettings(s: Settings, root: HTMLElement = document.documentElement): void {
  if (!root.dataset['fixedTheme']) root.dataset['theme'] = s.theme;
  if (s.accent === 'auto') root.style.removeProperty('--main');
  else root.style.setProperty('--main', s.accent);
  root.style.setProperty('--user-typer-size', `${s.fontSize}rem`);
  root.dataset['caret'] = s.caret;
  root.dataset['smooth'] = s.smooth;
  root.dataset['anim'] = s.anim ? 'on' : 'off';
  root.dataset['keyboard'] = s.keyboard ? 'on' : 'off';
  root.dataset['view'] = s.view;
  root.dataset['focus'] = s.focus ? 'on' : 'off';
}
