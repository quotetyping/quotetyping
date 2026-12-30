const NAMES: Record<string, Record<string, string>> = {
  hr: { 'sr-latn-windows': 'Croatian' },
};

export const layoutName = (layout: { id: string; name: string }, lang: string): string =>
  NAMES[lang]?.[layout.id] ?? layout.name;
