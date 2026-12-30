import type { LanguageIndex } from '../data/types';
import type { InputMode } from '../engine/profiles';
import { type MessageKey, translator } from '../i18n';
import { languageName } from '../i18n/formats';
import { type Choice, choose } from './choose';
import { layoutName } from '../data/layout-name';
import { loadIndex, loadLanguages, loadLayoutList } from './data';
import type { Settings } from './settings';
import type { Store } from './store';

const INPUT_MODES: Record<string, InputMode[]> = {
  ja: ['romaji', 'ime', 'native'],
  zh: ['pinyin', 'ime'],
  // In Taiwan people type with zhuyin: the system input method comes first.
  'zh-Hant': ['ime', 'pinyin'],
  eo: ['xsystem', 'native'],
};
export const inputModes = (lang: string): InputMode[] => INPUT_MODES[lang] ?? ['native'];

export interface Practice {
  lang: string;
  layout: string;
  input: InputMode;
  list: string;
}

const SIZES = ['200', '', '5000'];
const wordLists = (index: LanguageIndex): string[] =>
  index.lists?.length ? [...SIZES, ...index.lists] : [''];

function siteDefault(s: Settings): Settings {
  const site = document.documentElement.lang;
  // Practice languages are base codes, except Chinese in Traditional characters.
  const lang = site === 'zh-Hant' ? 'zh-Hant' : (site.split('-')[0] ?? '');
  // The first layout for Portuguese is the Brazilian one.
  const layout = site === 'pt-PT' ? 'pt-pt-windows' : '';
  return { ...s, lang, layout, input: inputModes(lang)[0] ?? 'native' };
}

export async function resolvePractice(settings: Settings): Promise<Practice> {
  const s = settings.lang ? settings : siteDefault(settings);
  const languages = await loadLanguages();
  const lang = languages.some((l) => l.lang === s.lang) ? s.lang : 'en';
  const index = await loadIndex(lang);
  const layout = index.layouts.includes(s.layout) ? s.layout : (index.layouts[0] ?? 'en-windows');
  const modes = inputModes(lang);
  const input = modes.includes(s.input) ? s.input : (modes[0] ?? 'native');
  const list = wordLists(index).includes(s.list) ? s.list : '';
  return { lang, layout, input, list };
}

export const listName = (t: ReturnType<typeof translator>, id: string): string =>
  /^\d*$/.test(id) ? t('unit.words', { count: Number(id || 1000) }) : t(`list.${id}` as MessageKey);

type Pick = 'lang' | 'layout' | 'input' | 'list';
const TITLES: Record<Pick, MessageKey> = {
  lang: 'picker.language',
  layout: 'picker.layout',
  input: 'picker.input',
  list: 'picker.list',
};

export async function mountPicker(root: HTMLElement, store: Store, locale: string): Promise<void> {
  const t = translator(locale);
  const [languages, layouts] = await Promise.all([loadLanguages(), loadLayoutList()]);
  const button = root.querySelector('button') as HTMLButtonElement;
  const dialog = root.querySelector('dialog') as HTMLDialogElement;
  const langName = (id: string) => languageName(locale, id);

  const lists = async (p: Practice): Promise<Record<Pick, Choice[]>> => ({
    lang: languages
      .map((l) => {
        const label = langName(l.lang);
        return label === l.native
          ? { value: l.lang, label }
          : { value: l.lang, label, note: l.native };
      })
      .sort((a, b) => a.label.localeCompare(b.label, locale)),
    layout: (await loadIndex(p.lang)).layouts.map((id) => {
      const entry = layouts.find((l) => l.id === id);
      return {
        value: id,
        label: entry ? layoutName(entry, p.lang) : id,
        note: entry?.platform ?? '',
      };
    }),
    input: inputModes(p.lang).map((m) => ({ value: m, label: t(`input.${m}` as MessageKey) })),
    // Only the typing test uses the chosen list.
    list: ('lists' in root.dataset ? wordLists(await loadIndex(p.lang)) : ['']).map((id) => ({
      value: id,
      label: listName(t, id),
    })),
  });

  const tabs = async (p: Practice) => {
    const all = await lists(p);
    return (['lang', 'layout', 'input', 'list'] as const).map((id) => ({
      id,
      title: t(TITLES[id]),
      choices: all[id],
      current: p[id],
    }));
  };

  const render = async (s: Settings) => {
    const p = await resolvePractice(s);
    (button.querySelector('span') as HTMLElement).textContent = langName(p.lang);
    // What is chosen, in words for the tooltip and as ids.
    const chosen = (await tabs(p)).filter((x) => x.choices.length > 1);
    button.title = chosen
      .map((x) => `${x.title}: ${x.choices.find((c) => c.value === x.current)?.label ?? x.current}`)
      .join('\n');
    Object.assign(button.dataset, p);
  };

  button.addEventListener('click', () => {
    void (async () => {
      const p = await resolvePractice(store.settings());
      const picked = await choose(dialog, t('picker.title'), await tabs(p));
      if (!picked) return;
      const { id, value } = picked;
      const chosen = !!store.settings().lang;
      if (value === p[id as Pick] && (chosen || id !== 'lang')) return;
      if (id === 'lang')
        store.saveSettings({
          lang: value,
          layout: '',
          input: inputModes(value)[0] ?? 'native',
          list: '',
        });
      // With a layout or an input method the language is chosen too.
      else if (id === 'layout') store.saveSettings({ ...p, layout: value });
      else if (id === 'input') store.saveSettings({ ...p, input: value as InputMode });
      else {
        // A word list is for the tests made of words.
        const { mode } = store.settings();
        const words = mode === 'words' || mode === 'time';
        store.saveSettings({ ...p, list: value, ...(words ? {} : { mode: 'words' as const }) });
      }
    })();
  });

  await render(store.settings());
  store.onSettings((s) => void render(s));
}
