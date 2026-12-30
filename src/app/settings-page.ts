import { codeName } from '../data/code-languages';
import { type MessageKey, translator } from '../i18n';
import { formatNumber, languageName } from '../i18n/formats';
import { MAX_BACKUP, makeBackup, parseBackup, restoreBackup } from './backup';
import { SHELF } from './books';
import { GAMES } from './games';
import { PROGRESS } from './lessons';
import { listName } from './practice';
import { RECORDS, type Records } from './result';
import { DEFAULTS, SCHEMA, type SettingKey, type Settings } from './settings';
import { keySound } from './sound';
import type { Store } from './store';

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) =>
  root.querySelector(sel) as T;

export function parseValue(key: SettingKey, value: string): unknown {
  const spec = SCHEMA[key];
  switch (spec.kind) {
    case 'flag':
      return value === 'true';
    case 'range':
      return value.trim() === '' ? undefined : Number(value);
    case 'choice':
      return (spec.values as readonly (string | number)[]).find((v) => String(v) === value);
    case 'text':
    case 'chars':
      return value;
  }
}

export class SettingsPage {
  private readonly root: HTMLElement;
  private readonly store: Store;
  private readonly locale: string;
  private readonly t: ReturnType<typeof translator>;
  private noteTimer = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    this.root = root;
    this.store = store;
    this.locale = locale;
    this.t = translator(locale);
    root.addEventListener('click', (e) => this.onClick(e));
    // Sliders follow the pointer; number fields wait until the user is done typing.
    root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.type === 'range') this.save(el.dataset['key'] as SettingKey, el.value);
    });
    root.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.type === 'number') this.save(el.dataset['key'] as SettingKey, el.value);
      else if (el.type === 'file') {
        const file = el.files?.[0];
        if (file) void this.import(file);
        el.value = ''; // the same file can be picked again
      }
    });
    store.onSettings((s) => {
      this.sync(s);
      void this.renderRecords();
    });
  }

  async load(): Promise<void> {
    this.sync(this.store.settings());
    await this.renderRecords();
    this.root.dataset['ready'] = '1';
  }

  private save(key: SettingKey, value: string): void {
    const v = parseValue(key, value);
    // An empty field goes back to the value in use.
    if (v === undefined) this.sync(this.store.settings());
    else this.store.saveSettings({ [key]: v });
  }

  private sync(s: Settings): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-key]')) {
      const value = String(s[el.dataset['key'] as SettingKey]);
      if (el instanceof HTMLInputElement) el.value = value;
      else
        for (const b of el.querySelectorAll<HTMLElement>('[data-value]'))
          b.setAttribute('aria-checked', String(b.dataset['value'] === value));
    }
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-out]'))
      el.textContent = formatNumber(this.locale, s[el.dataset['out'] as 'fontSize' | 'volume']);
  }

  private onClick(e: MouseEvent): void {
    const button = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!button) return;
    const value = button.dataset['value'] ?? '';
    const key = button.closest<HTMLElement>('[data-key]')?.dataset['key'] as SettingKey | undefined;
    if (key) {
      this.save(key, value);
      if (key === 'sound') keySound(this.store.settings(), true);
      else if (key === 'errSound' && value === 'true') keySound(this.store.settings(), false);
      return;
    }
    switch (button.dataset['act']) {
      case 'listen':
        this.listen();
        break;
      case 'export':
        void this.export();
        break;
      case 'import':
        $(this.root, '#import-file').click();
        break;
      case 'clear':
        void this.clear(value);
        break;
      case 'delete-all':
        void this.deleteAll();
        break;
    }
  }

  private listen(): void {
    const s = this.store.settings();
    if (s.sound !== 'off') keySound(s, true);
    else if (s.errSound) keySound(s, false);
    else keySound({ ...s, sound: 'click' }, true);
  }

  private note(text: string, error = false): void {
    const el = $(this.root, '#settings-note');
    window.clearTimeout(this.noteTimer);
    el.textContent = text;
    el.classList.toggle('err', error);
    el.hidden = false;
    this.noteTimer = window.setTimeout(() => (el.hidden = true), 6000);
  }

  private async renderRecords(): Promise<void> {
    const records = (await this.store.get<Records>(RECORDS).catch(() => undefined)) ?? {};
    const { unit } = this.store.settings();
    const rows = Object.entries(records)
      .map(([key, best]) => ({ name: this.recordName(key), best }))
      .sort((a, b) => a.name.localeCompare(b.name, this.locale, { numeric: true }));
    $(this.root, '#no-records').hidden = rows.length > 0;
    $(this.root, '#records').hidden = !rows.length;
    $(this.root, '#records tbody').replaceChildren(
      ...rows.map(({ name, best }) => {
        const tr = document.createElement('tr');
        const speed = Math.round(unit === 'wpm' ? best.cpm / 5 : best.cpm);
        for (const [i, text] of [
          name,
          `${speed} ${this.t(`unit.${unit}`)}`,
          `${best.accuracy}%`,
        ].entries()) {
          const td = document.createElement('td');
          td.textContent = text;
          if (i) td.className = 'num';
          tr.append(td);
        }
        return tr;
      }),
    );
  }

  private recordName(key: string): string {
    const [first = '', mode = '', length, flags = ''] = key.split('/');
    const [lang = '', list] = first.split(':');
    if (lang === 'code') return `${this.t('mode.code')} · ${codeName(mode)}`;
    return [
      languageName(this.locale, lang),
      list ? listName(this.t, list) : '',
      [this.t(`mode.${mode}` as MessageKey), length].filter(Boolean).join(' '),
      flags.includes('p') ? this.t('test.punct') : '',
      flags.includes('n') ? this.t('test.nums') : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  private async export(): Promise<void> {
    try {
      const body = JSON.stringify(await makeBackup(this.store));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
      const now = new Date();
      const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-');
      a.download = `quotetyping-${day}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch {
      this.note(this.t('set.storageError'), true);
    }
  }

  private async import(file: File): Promise<void> {
    let parsed: ReturnType<typeof parseBackup>;
    try {
      if (file.size > MAX_BACKUP) throw new Error('backup too big');
      parsed = parseBackup(await file.text());
    } catch {
      this.note(this.t('set.import.bad'), true);
      return;
    }
    try {
      const count = await restoreBackup(this.store, parsed);
      this.note(this.t('set.import.done', { count }));
    } catch {
      this.note(this.t('set.storageError'), true);
    }
  }

  private async clear(what: string): Promise<void> {
    if (!confirm(this.t(`set.clear.${what}.confirm` as MessageKey))) return;
    if (what === 'settings') {
      // What the user types (language, layout, input method) is not a preference to reset.
      const { lang, layout, input } = this.store.settings();
      this.store.saveSettings({ ...DEFAULTS, lang, layout, input });
    } else {
      const key = { records: RECORDS, lessons: PROGRESS, books: SHELF, games: GAMES }[what];
      if (!key) return;
      try {
        await this.store.set(key, {});
      } catch {
        this.note(this.t('set.storageError'), true);
        return;
      }
      await this.renderRecords();
    }
    this.note(this.t('set.clear.done'));
  }

  private async deleteAll(): Promise<void> {
    if (!confirm(this.t('set.deleteAll.confirm'))) return;
    try {
      await this.store.clearAll();
      this.note(this.t('set.deleteAll.done'));
    } catch {
      this.note(this.t('set.storageError'), true);
    }
  }
}
