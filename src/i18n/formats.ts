type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;
export type Unit = 'second' | 'minute' | 'hour';
type DateStyle = 'long' | 'medium';

export interface Formats {
  names: Record<string, string>;
  dates: Record<DateStyle, { pattern: string; months: string[] }>;
  decimal: string;
  group: string;
  groupFrom: number;
  units: Record<Unit, Forms>;
}

const tag = (locale: string) => (locale === 'mr' ? 'mr-u-nu-latn' : locale);

const loaded = new Map<string, Formats>();
const files = import.meta.glob<{ default: Formats }>('./formats/*.json');

export async function loadFormats(locale: string): Promise<void> {
  if (loaded.has(locale)) return;
  const mod = await files[`./formats/${locale}.json`]?.();
  if (mod) loaded.set(locale, mod.default);
}

export function languageName(locale: string, id: string): string {
  const own = loaded.get(locale)?.names[id];
  return own ?? new Intl.DisplayNames([locale], { type: 'language' }).of(id) ?? id;
}

export function formatNumber(locale: string, n: number, fraction?: number): string {
  const own = loaded.get(locale);
  const digits =
    fraction === undefined
      ? {}
      : { minimumFractionDigits: fraction, maximumFractionDigits: fraction };
  if (!own) return new Intl.NumberFormat(tag(locale), digits).format(n);
  const useGrouping = Math.abs(n) >= own.groupFrom;
  return new Intl.NumberFormat('en', { ...digits, useGrouping })
    .format(n)
    .replace(/[.,]/g, (c) => (c === '.' ? own.decimal : own.group));
}

export function formatUnit(locale: string, n: number, unit: Unit): string {
  const own = loaded.get(locale)?.units[unit];
  // Seconds stand in tight places: "15s".
  const unitDisplay = unit === 'second' ? 'narrow' : 'short';
  if (!own)
    return new Intl.NumberFormat(tag(locale), { style: 'unit', unit, unitDisplay }).format(n);
  const form = own[new Intl.PluralRules(locale).select(n)] ?? own.other ?? '{n}';
  return form.replace('{n}', formatNumber(locale, n));
}

export function formatDate(locale: string, date: Date | number, style: DateStyle): string {
  const own = loaded.get(locale)?.dates[style];
  if (!own) {
    const time = style === 'medium' ? { timeStyle: 'short' as const } : {};
    return new Intl.DateTimeFormat(tag(locale), { dateStyle: style, ...time }).format(date);
  }
  const at = new Date(date);
  const two = (n: number) => String(n).padStart(2, '0');
  const parts: Record<string, string> = {
    d: String(at.getDate()),
    dd: two(at.getDate()),
    m: own.months[at.getMonth()] ?? '',
    y: String(at.getFullYear()),
    time: `${two(at.getHours())}:${two(at.getMinutes())}`,
  };
  return own.pattern.replace(/\{(\w+)\}/g, (all, name: string) => parts[name] ?? all);
}
