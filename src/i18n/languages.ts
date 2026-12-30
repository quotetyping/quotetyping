import { type CollectionEntry, getCollection } from 'astro:content';
import { SOURCE_LOCALE } from '.';

export interface LanguagePage {
  lang: string;
  slug: string;
  entry: CollectionEntry<'languages'>;
}

export async function languagePages(locale: string): Promise<LanguagePage[]> {
  const all = await getCollection('languages');
  const of = (id: string) => id.split('/') as [string, string];
  const slugs = new Map(
    all.filter((e) => of(e.id)[0] === SOURCE_LOCALE).map((e) => [of(e.id)[1], e.data.slug ?? '']),
  );
  return all
    .filter((e) => of(e.id)[0] === locale)
    .map((entry) => {
      const lang = of(entry.id)[1];
      return { lang, slug: slugs.get(lang) ?? lang, entry };
    });
}
