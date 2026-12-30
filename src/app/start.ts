import { loadCatalog, SOURCE_LOCALE } from '../i18n';
import { loadLanguages } from './data';
import { inputModes } from './practice';
import { getStore } from './store';

async function chooseFromLink(): Promise<void> {
  const url = new URL(location.href);
  const lang = url.searchParams.get('lang');
  if (!lang) return;
  url.searchParams.delete('lang');
  history.replaceState(history.state, '', url);
  const store = getStore();
  // Someone who already practices this language keeps their own layout.
  if (store.settings().lang === lang) return;
  if ((await loadLanguages()).some((l) => l.lang === lang))
    store.saveSettings({ lang, layout: '', input: inputModes(lang)[0] ?? 'native' });
}
let chosen: Promise<void> | undefined;

export async function start(
  root: HTMLElement | null,
  run: (root: HTMLElement, locale: string) => unknown,
): Promise<void> {
  if (!root) return;
  const locale = root.dataset['locale'] ?? SOURCE_LOCALE;
  // Without the files (no network) the page still works, in English.
  chosen ??= chooseFromLink().catch(() => undefined);
  await Promise.all([chosen, loadCatalog(locale).catch(() => undefined)]);
  run(root, locale);
}
