import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { LOCALES } from '../i18n/locales.ts';

const ids = new Set(LOCALES.map((l) => l.id));

async function pages(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true }))
    if (entry.isFile() && entry.name === 'index.html')
      out.push(relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'));
  return out;
}

export function alternates(path: string, all: Set<string>, site: string): string {
  const [locale, ...rest] = path.split('/');
  if (!locale || !ids.has(locale)) return '';
  const tail = rest.join('/');
  const url = (id: string) => `${site}/${id}/${tail.replace(/index\.html$/, '')}`;
  const have = LOCALES.filter((l) => all.has(`${l.id}/${tail}`));
  if (have.length < 2) return '';
  const links = have.map((l) => `<link rel="alternate" hreflang="${l.id}" href="${url(l.id)}">`);
  if (have.some((l) => l.id === 'en'))
    links.push(`<link rel="alternate" hreflang="x-default" href="${url('en')}">`);
  return links.join('');
}

export default function alternatesIntegration(): AstroIntegration {
  let site = '';
  return {
    name: 'alternates',
    hooks: {
      'astro:config:done': ({ config }) => {
        site = (config.site ?? '').replace(/\/$/, '');
      },
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const list = await pages(root);
        const all = new Set(list);
        await Promise.all(
          list.map(async (path) => {
            const file = join(root, path);
            const html = await readFile(file, 'utf8');
            if (html.includes('name="robots" content="noindex"')) return;
            const links = alternates(path, all, site);
            if (links) await writeFile(file, html.replace('</head>', `${links}</head>`));
          }),
        );
      },
    },
  };
}
