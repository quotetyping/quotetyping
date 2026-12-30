// @ts-check
import { defineConfig } from 'astro/config';
import alternates from './src/build/alternates.ts';
import manifests from './src/build/manifest.ts';
import csp from './src/build/csp.ts';
import { LOCALES } from './src/i18n/locales.ts';

const locales = LOCALES.map((l) => l.id);

export default defineConfig({
  site: 'https://quotetyping.com',
  output: 'static',
  trailingSlash: 'always',
  i18n: {
    locales,
    defaultLocale: 'en',
    routing: { prefixDefaultLocale: true, redirectToDefaultLocale: false },
  },
  integrations: [
    alternates(),
    manifests(),
    // Last: it hashes the scripts the steps before may have written.
    csp(),
  ],
});
