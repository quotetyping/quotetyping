import { type CollectionEntry, getCollection } from 'astro:content';

export interface Guide {
  slug: string;
  entry: CollectionEntry<'guides'>;
}

export async function guides(locale: string): Promise<Guide[]> {
  return (await getCollection('guides'))
    .filter((e) => e.id.startsWith(`${locale}/`))
    .sort((a, b) => a.data.order - b.data.order)
    .map((entry) => ({ slug: entry.id.slice(locale.length + 1), entry }));
}
