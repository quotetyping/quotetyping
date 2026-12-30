const MAP: Record<string, string> = {
  c: 'ĉ',
  g: 'ĝ',
  h: 'ĥ',
  j: 'ĵ',
  s: 'ŝ',
  u: 'ŭ',
};

function accented(base: string): string | undefined {
  const lower = MAP[base.toLowerCase()];
  if (!lower) return undefined;
  return base === base.toLowerCase() ? lower : lower.toUpperCase();
}

export function xToEsperanto(typed: string): { text: string; rest: string } {
  let text = '';
  const chars = [...typed];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i] ?? '';
    const next = chars[i + 1];
    const acc = accented(c);
    if (acc && (next === 'x' || next === 'X')) {
      text += acc;
      i++;
    } else if (acc && next === undefined) {
      return { text, rest: c };
    } else text += c;
  }
  return { text, rest: '' };
}

export function xRestOk(rest: string, remaining: string): boolean {
  const next = [...remaining][0] ?? '';
  return next === rest || next === accented(rest);
}
