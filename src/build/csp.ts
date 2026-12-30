import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

const INLINE = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g;

export function policy(html: string): string {
  const hashes = new Set<string>();
  for (const [, attrs = '', body = ''] of html.matchAll(INLINE)) {
    if (attrs.includes('application/ld+json')) continue; // data, never run
    hashes.add(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
  }
  return [
    "default-src 'self'",
    `script-src 'self' ${[...hashes].join(' ')}`.trim(),
    // Positions and colors are set in style attributes, also by the keyboard and the charts.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

const CHARSET = /<meta charset="utf-8"\s*\/?>/i;

export function withPolicy(html: string, file = 'page'): string {
  // A page without the charset tag would go out without a policy: stop the build instead.
  if (!CHARSET.test(html)) throw new Error(`csp: no <meta charset> in ${file}`);
  return html.replace(
    CHARSET,
    (m) => `${m}<meta http-equiv="Content-Security-Policy" content="${policy(html)}">`,
  );
}

export default function csp(): AstroIntegration {
  return {
    name: 'csp',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const files = (await readdir(root, { recursive: true })).filter((f) => f.endsWith('.html'));
        await Promise.all(
          files.map(async (f) => {
            const file = join(root, f);
            await writeFile(file, withPolicy(await readFile(file, 'utf8'), f));
          }),
        );
      },
    },
  };
}
