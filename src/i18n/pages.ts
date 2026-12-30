import { type CollectionEntry, getCollection } from 'astro:content';
import { EMAIL, WALLETS } from '../site';
import { SOURCE_LOCALE } from '.';

const known = { email: EMAIL !== '', wallets: WALLETS.length > 0 };

export interface TextPage {
  slug: string;
  lang: string;
  entry: CollectionEntry<'pages'>;
  needs: CollectionEntry<'pages'>['data']['needs'];
}

export async function textPages(locale: string): Promise<TextPage[]> {
  const all = new Map((await getCollection('pages')).map((e) => [e.id, e]));
  return [...all.values()]
    .filter((e) => e.id.startsWith(`${SOURCE_LOCALE}/`))
    .filter((e) => !e.data.needs || known[e.data.needs])
    .sort((a, b) => (a.data.order ?? 99) - (b.data.order ?? 99))
    .map((source) => {
      const slug = source.id.slice(SOURCE_LOCALE.length + 1);
      const own = all.get(`${locale}/${slug}`);
      return {
        slug,
        lang: own ? locale : SOURCE_LOCALE,
        entry: own ?? source,
        needs: source.data.needs,
      };
    });
}
