import { formatNumber, formatUnit, loadFormats } from './formats';
import en from './messages/en.json';

export type Message = string | Partial<Record<Intl.LDMLPluralRule, string>>;
export type Catalog = Partial<Record<MessageKey, Message>>;
export type MessageKey = keyof typeof en;
export type Params = Record<string, string | number>;

export const SOURCE_LOCALE = 'en';
const catalogs = new Map<string, Catalog>([[SOURCE_LOCALE, en]]);
const files = import.meta.glob<{ default: Catalog }>(['./messages/*.json', '!./messages/en.json']);
const plurals = new Map<string, Intl.PluralRules>();

export async function loadCatalog(locale: string): Promise<void> {
  if (catalogs.has(locale)) return;
  const [mod] = await Promise.all([files[`./messages/${locale}.json`]?.(), loadFormats(locale)]);
  if (mod) catalogs.set(locale, mod.default);
}

function plural(locale: string, n: number): Intl.LDMLPluralRule {
  let rules = plurals.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    plurals.set(locale, rules);
  }
  return rules.select(n);
}

export function t(locale: string, key: MessageKey, params: Params = {}): string {
  const msg: Message = catalogs.get(locale)?.[key] ?? en[key];
  let text: string;
  if (typeof msg === 'string') text = msg;
  else {
    const n = Number(params['count'] ?? 0);
    text = msg[plural(locale, n)] ?? msg.other ?? '';
  }
  return text.replace(/\{(\w+)\}/g, (all, name: string) => {
    const v = params[name];
    if (v === undefined) return all;
    return typeof v === 'number' ? formatNumber(locale, v) : v;
  });
}

export const translator =
  (locale: string) =>
  (key: MessageKey, params?: Params): string =>
    t(locale, key, params);

export const seconds = (locale: string, n: number): string => formatUnit(locale, n, 'second');

export function formatDuration(locale: string, secs: number): string {
  const min = Math.floor(secs / 60);
  const minutes = formatUnit(locale, min % 60, 'minute');
  return min < 60 ? minutes : `${formatUnit(locale, Math.floor(min / 60), 'hour')} ${minutes}`;
}
