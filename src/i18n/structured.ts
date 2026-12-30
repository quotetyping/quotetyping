type Thing = Record<string, unknown>;

const SITE = 'QuoteTyping';

export const website = (url: string, lang: string, description: string): Thing => ({
  '@type': 'WebSite',
  name: SITE,
  url,
  inLanguage: lang,
  description,
});

export const article = (
  url: string,
  lang: string,
  headline: string,
  description: string,
): Thing => ({
  '@type': 'Article',
  headline,
  description,
  inLanguage: lang,
  url,
  author: { '@type': 'Organization', name: SITE },
  publisher: { '@type': 'Organization', name: SITE },
});

export const breadcrumbs = (items: [string, string][]): Thing => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, item], i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name,
    item,
  })),
});

export const ldJson = (things: Thing[]): string =>
  JSON.stringify({ '@context': 'https://schema.org', '@graph': things }).replaceAll(
    '<',
    '\\' + 'u003c',
  );
