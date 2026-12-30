import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const pages = defineCollection({
  loader: glob({
    base: './src/content/pages',
    pattern: '*/*.md',
    generateId: ({ entry }) => entry.replace(/\.md$/, ''),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    link: z.string().optional(),
    order: z.number().optional(),
    needs: z.enum(['email', 'wallets']).optional(),
  }),
});

const languages = defineCollection({
  loader: glob({
    base: './src/content/languages',
    pattern: '*/*.md',
    generateId: ({ entry }) => entry.replace(/\.md$/, ''),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    slug: z.string().optional(),
  }),
});

const guides = defineCollection({
  loader: glob({
    base: './src/content/guides',
    pattern: '*/*.md',
    generateId: ({ entry }) => entry.replace(/\.md$/, ''),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number(),
    keyboards: z.array(z.string()).optional(),
  }),
});

export const collections = { pages, languages, guides };
