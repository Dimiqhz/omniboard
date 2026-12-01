const sources = import.meta.glob(['./**/*.{ts,tsx,css}', '!./**/*.spec.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/g;
const FUNCTIONAL_COLOR = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/gi;
const PIXEL_VALUE = /(?<![\w.])(\d+(?:\.\d+)?)px\b/g;
const HAIRLINE_PROPERTY = /^(?:border|outline)(?:-[a-z]+)*$|^(?:width|height)$/;

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

function propertyBefore(source: string, index: number): string | null {
  const declarationStart = Math.max(
    source.lastIndexOf(';', index),
    source.lastIndexOf('{', index),
    source.lastIndexOf('\n', index),
  );
  const match = /([a-z-]+)\s*:[^:]*$/i.exec(source.slice(declarationStart + 1, index));
  return match?.[1] ?? null;
}

/** Returns violation descriptions with line number and value; block comments are not checked. */
export function findRawDesignValues(rawSource: string): string[] {
  const source = rawSource.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );
  const violations: string[] = [];

  for (const pattern of [HEX_COLOR, FUNCTIONAL_COLOR]) {
    for (const match of source.matchAll(pattern)) {
      violations.push(`строка ${String(lineOf(source, match.index))}: цвет ${match[0]}`);
    }
  }
  for (const match of source.matchAll(PIXEL_VALUE)) {
    const value = Number(match[1]);
    const property = propertyBefore(source, match.index);
    const isAllowed =
      value === 0 || (value === 1 && property !== null && HAIRLINE_PROPERTY.test(property));
    if (!isAllowed) {
      violations.push(`строка ${String(lineOf(source, match.index))}: размер ${match[0]}`);
    }
  }
  return violations;
}

describe('findRawDesignValues', () => {
  it.each([
    ['color: #fff;', 'цвет #fff'],
    ['background: #0B0D10;', 'цвет #0B0D10'],
    ['color: rgb(0 0 0);', 'цвет rgb('],
    ['color: RGBA(0,0,0,.5);', 'цвет RGBA('],
    ['color: hsl(10 20% 30%);', 'цвет hsl('],
    ['padding: 8px;', 'размер 8px'],
    ['margin: -4px;', 'размер 4px'],
    ['width: 0.5px;', 'размер 0.5px'],
    ['padding: 1px;', 'размер 1px'],
    ['gap: 12px 1px;', 'размер 12px'],
  ])('находит нарушение в «%s»', (source, expected) => {
    expect(findRawDesignValues(source).join('\n')).toContain(expected);
  });

  it.each([
    'color: var(--ob-color-text-primary);',
    'padding: 0 var(--ob-space-8);',
    'margin: 0px;',
    'border: 1px solid var(--ob-color-border-default);',
    'border-bottom: 1px solid red;',
    'outline: 1px dotted currentcolor;',
    'width: 1px;',
    'height: 1px;',
    '@media (max-width: 48em) {}',
    '/* #fff и 8px в комментарии */',
    'const id = "#root";',
  ])('пропускает «%s»', (source) => {
    expect(findRawDesignValues(source)).toEqual([]);
  });

  it('называет строку нарушения', () => {
    expect(findRawDesignValues('a {\n  padding: 8px;\n}')).toEqual(['строка 2: размер 8px']);
  });
});

describe('исходники workspace', () => {
  it('сканируют стили и код, а не пустой набор', () => {
    const files = Object.keys(sources);

    expect(files).toContain('./shared/ui/button.css');
    expect(files).toContain('./app/app.tsx');
    expect(files.some((file) => file.includes('.spec.'))).toBe(false);
  });

  it('не содержат hex/rgb/hsl-цветов и сырых px вне токенов', () => {
    const violations = Object.entries(sources).flatMap(([file, source]) =>
      typeof source === 'string'
        ? findRawDesignValues(source).map((violation) => `${file}, ${violation}`)
        : [],
    );

    expect(violations).toEqual([]);
  });
});
