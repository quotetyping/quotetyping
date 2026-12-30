export type Token = '' | 'key' | 'str' | 'num' | 'com' | 'name';

const words = (s: string) => new Set(s.split(' '));

const PYTHON_KEYWORDS = words(
  'and as assert async await break class continue def del elif else except finally for from ' +
    'global if import in is lambda nonlocal not or pass raise return try while with yield ' +
    'match case None True False self cls',
);

const PYTHON =
  /(#[^\n]*)|((?:[rbfu]|[rb][bf]|[bf]r)?(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'))|(\b(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?j?)\b)|(@[\w.]+)|([\p{L}_][\p{L}\p{N}_]*)/giu;

function python(code: string, out: Token[], from: number): void {
  const paint = (at: number, length: number, token: Token) =>
    out.fill(token, from + at, from + at + length);
  let previous = '';
  for (const m of code.matchAll(PYTHON)) {
    const [text, comment, string, number, decorator] = m;
    const at = m.index;
    if (comment) paint(at, text.length, 'com');
    else if (string) {
      paint(at, text.length, 'str');
      // f"…{expression}…": the expression is code again.
      if (/^(f|rf|fr)["']/i.test(text))
        for (const part of text.matchAll(/\{([^{}]+)\}/g)) {
          const start = at + part.index;
          paint(start, part[0].length, '');
          python(part[1] ?? '', out, from + start + 1);
        }
    } else if (number) paint(at, text.length, 'num');
    else if (decorator) paint(at, text.length, 'name');
    else if (PYTHON_KEYWORDS.has(text)) paint(at, text.length, 'key');
    // Names of functions and classes: where they are defined and where they are called.
    else if (/^(def|class)$/.test(previous) || /^\s*\(/.test(code.slice(at + text.length)))
      paint(at, text.length, 'name');
    previous = text;
  }
}

const C_TYPES = 'bool char double float int long short signed size_t unsigned void';
const JS =
  'async await break case catch class const continue default delete do else export extends false ' +
  'finally for from function get if import in instanceof let new null of return set static super ' +
  'switch this throw true try typeof undefined var void while yield';
const KEYWORDS: Record<string, Set<string>> = {
  javascript: words(JS),
  typescript: words(
    `${JS} abstract any as asserts boolean enum implements infer interface is keyof namespace never ` +
      'number private protected public readonly string type unknown',
  ),
  java: words(
    'abstract boolean break byte case catch char class continue default do double else enum extends ' +
      'false final finally float for if implements import instanceof int interface long new null ' +
      'package private protected public record return short static super switch this throw throws ' +
      'true try var void while yield',
  ),
  c: words(
    `${C_TYPES} break case const continue default do else enum extern for goto if inline NULL return ` +
      'sizeof static struct switch typedef union while',
  ),
  cpp: words(
    `${C_TYPES} auto break case catch class const constexpr continue default delete do else enum ` +
      'explicit false for friend if inline mutable namespace new noexcept nullptr operator override ' +
      'private protected public return sizeof static static_assert static_cast struct switch ' +
      'template this throw true try typename using virtual while',
  ),
  csharp: words(
    'abstract as async await base bool break case catch char class const continue decimal default do ' +
      'double else enum event false finally float for foreach get if in init int interface internal ' +
      'is long namespace new null object out override private protected public readonly record ref ' +
      'required return set static string struct switch this throw true try using var virtual void ' +
      'when while yield',
  ),
  go: words(
    'any bool break byte case chan const continue default defer else error false float64 for func go ' +
      'if import int interface iota map nil package range return rune select string struct switch ' +
      'true type var',
  ),
  rust: words(
    'as async await bool break char const continue crate dyn else enum f64 false fn for i32 if impl in ' +
      'let loop match mod move mut pub ref return self Self static str struct super trait true type ' +
      'u32 u64 u8 unsafe use usize where while',
  ),
  php: words(
    'abstract array as bool break case catch class const continue default do echo else enum exit ' +
      'extends false final finally float fn for foreach function if implements int interface match ' +
      'namespace new null private protected public readonly return static string switch throw trait ' +
      'true try use void while yield',
  ),
};

const tokens = (quoted: string): RegExp =>
  new RegExp(
    String.raw`(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(\$?"(?:\\.|[^"\\\n])*"|` +
      '`[^`]*`' +
      String.raw`|${quoted})|(\b(?:0x[\da-f_]+|\d[\d_]*(?:\.\d+)?)[a-z]*\b)|(#\[[^\]]*\]|[#@][a-z]+)|([\p{L}_$][\p{L}\p{N}_$]*)`,
    'giu',
  );
const ONE_CHARACTER = tokens(String.raw`'(?:\\.[^'\n]*|[^'\\\n])'`);
const TEXT = tokens(String.raw`'(?:\\.|[^'\\\n])*'`);
const DEFINES = /^(class|enum|fn|func|function|interface|namespace|new|record|struct|trait|type)$/;

function cLike(language: string) {
  const keywords = KEYWORDS[language] ?? new Set();
  const pattern = /script$|^php$/.test(language) ? TEXT : ONE_CHARACTER;
  return function paintCode(code: string, out: Token[], from: number): void {
    const paint = (at: number, length: number, token: Token) =>
      out.fill(token, from + at, from + at + length);
    let previous = '';
    let end = 0;
    for (const m of code.matchAll(pattern)) {
      const [text, comment, string, number, directive] = m;
      const at = m.index;
      if (comment) paint(at, text.length, 'com');
      else if (string) {
        paint(at, text.length, 'str');
        // `…${expression}…` and $"…{expression}…": the expression is code again.
        const inside = text.startsWith('`') ? /\$\{([^{}]+)\}/g : /\{([^{}]+)\}/g;
        if (/^[`$]/.test(text) && language !== 'go')
          for (const part of text.matchAll(inside)) {
            const start = at + part.index;
            paint(start, part[0].length, '');
            paintCode(part[1] ?? '', out, from + start + part[0].indexOf('{') + 1);
          }
      } else if (number) paint(at, text.length, 'num');
      else if (directive) paint(at, text.length, 'name');
      else if (keywords.has(text)) paint(at, text.length, 'key');
      else if (
        (DEFINES.test(previous) && !code.slice(end, at).trim()) ||
        /^!?\s*\(/.test(code.slice(at + text.length))
      )
        paint(at, text.length, 'name');
      previous = text;
      end = at + text.length;
    }
  };
}

const LANGUAGES: Record<string, typeof python> = {
  python,
  ...Object.fromEntries(Object.keys(KEYWORDS).map((id) => [id, cLike(id)])),
};

export function highlight(code: string, language: string): Token[] {
  const out = new Array<Token>(code.length).fill('');
  LANGUAGES[language]?.(code, out, 0);
  return out;
}
