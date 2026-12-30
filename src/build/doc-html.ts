export interface Part {
  id: string;
  title: string;
  body: string;
}

export function splitDoc(html: string): { intro: string; parts: Part[] } {
  const rest = html.split(/(?=<h2[\s>])/);
  const intro = /^\s*<h2[\s>]/.test(rest[0] ?? '') ? '' : (rest.shift() ?? '');
  const parts = rest.map((chunk) => {
    const m = /^<h2([^>]*)>([\s\S]*?)<\/h2>([\s\S]*)$/.exec(chunk);
    const id = /\bid="([^"]*)"/.exec(m?.[1] ?? '')?.[1] ?? '';
    return { id, title: m?.[2] ?? '', body: (m?.[3] ?? chunk).trim() };
  });
  return { intro: intro.trim(), parts };
}

const cap = (name: string) => `<kbd>${name}</kbd>`;

export const withKeys = (html: string): string =>
  html.replace(/<tr>\s*<td>([^<]*)<\/td>/g, (_, cell: string) => {
    const text = cell.trim();
    const words = text.split(/\s+/);
    let keys = cap(text);
    if (/[↑↓]/.test(text)) keys = words.map(cap).join(' ');
    else if (text.includes('+'))
      keys = text
        .split('+')
        .map((k) => cap(k.trim()))
        .join(' + ');
    // "Enter or Space" (five words in Turkish): what stands between the two keys stays text.
    else if (words.length === 3 || words.length === 5) {
      const half = (words.length - 1) / 2;
      const [a, or, b] = [words.slice(0, 1), words.slice(1, 1 + half), words.slice(1 + half)];
      keys = `${cap(a.join(' '))} ${or.join(' ')} ${cap(b.join(' '))}`;
    }
    return `<tr><td class="keys">${keys}</td>`;
  });
