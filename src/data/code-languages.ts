export const CODE_LANGUAGES = {
  python: 'Python',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  go: 'Go',
  rust: 'Rust',
  php: 'PHP',
} as const;

export type CodeLanguage = keyof typeof CODE_LANGUAGES;

export const codeName = (id: string): string =>
  (CODE_LANGUAGES as Record<string, string>)[id] ?? id;
