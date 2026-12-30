import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { LOCALES } from '../i18n/locales.ts';

export const THEME = { background: '#2a211c', main: '#d4a373' };

export function manifest(locale: string, tagline: string): object {
  const l = LOCALES.find((x) => x.id === locale);
  return {
    name: 'QuoteTyping',
    short_name: 'QuoteTyping',
    description: tagline,
    lang: locale,
    dir: l?.dir ?? 'ltr',
    id: `/${locale}/`,
    start_url: `/${locale}/`,
    scope: '/',
    display: 'standalone',
    background_color: THEME.background,
    theme_color: THEME.background,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export default function manifests(): AstroIntegration {
  return {
    name: 'manifests',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        for (const { id } of LOCALES) {
          const messages = JSON.parse(
            await readFile(new URL(`../i18n/messages/${id}.json`, import.meta.url), 'utf8'),
          ) as Record<string, string>;
          await writeFile(
            `${root}${id}/manifest.webmanifest`,
            JSON.stringify(manifest(id, messages['site.tagline'] ?? '')),
          );
        }
      },
    },
  };
}
