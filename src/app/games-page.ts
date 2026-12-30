import { seconds, translator } from '../i18n';
import { GAMES, type Games, ghostTime, noGames } from './games';
import { resolvePractice } from './practice';
import type { Store } from './store';

export class GamesList {
  private readonly root: HTMLElement;
  private readonly store: Store;
  private readonly locale: string;

  constructor(root: HTMLElement, store: Store, locale: string) {
    this.root = root;
    this.store = store;
    this.locale = locale;
    store.onSettings(() => void this.load());
  }

  async load(): Promise<void> {
    const t = translator(this.locale);
    const { lang, input } = await resolvePractice(this.store.settings());
    // Without storage (private mode) there is nothing to show.
    const games = (await this.store.get<Games>(GAMES).catch(() => undefined)) ?? noGames();
    const score = games.falling[lang]?.score;
    const ghost = games.race[`${lang}/${input}`]?.ghost;
    this.show('falling', score ? t('falling.best', { n: score }) : '');
    this.show(
      'race',
      ghost
        ? `${t('race.ghost')}: ${seconds(this.locale, Math.round(ghostTime(ghost) * 10) / 10)}`
        : '',
    );
    this.root.dataset['ready'] = '1';
  }

  private show(game: string, text: string): void {
    const el = this.root.querySelector<HTMLElement>(`[data-best="${game}"]`);
    if (el) el.textContent = text;
  }
}
