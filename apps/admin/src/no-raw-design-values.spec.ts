const SCANNED_EXTENSIONS = ['.ts', '.html', '.scss', '.css'];
const SKIPPED_DIRECTORIES = new Set(['fonts']);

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

function blankOut(text: string): string {
  return text.replace(/[^\n]/g, ' ');
}

function withoutComments(source: string, isScss: boolean): string {
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, blankOut);
  return isScss ? withoutBlocks.replace(/(^|\s)\/\/[^\n]*/g, blankOut) : withoutBlocks;
}

/** Returns violation descriptions giving the line number and the value. */
export function findRawDesignValues(rawSource: string, isScss = false): string[] {
  const source = withoutComments(rawSource, isScss);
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

function listSources(root: string): string[] {
  const fs = process.getBuiltinModule('node:fs');
  const path = process.getBuiltinModule('node:path');
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : listSources(full);
    const isSource = SCANNED_EXTENSIONS.some((extension) => entry.name.endsWith(extension));
    return isSource && !entry.name.endsWith('.spec.ts') ? [full] : [];
  });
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
    'font-family: #{$family};',
  ])('пропускает «%s»', (source) => {
    expect(findRawDesignValues(source)).toEqual([]);
  });

  it('называет строку нарушения', () => {
    expect(findRawDesignValues('a {\n  padding: 8px;\n}')).toEqual(['строка 2: размер 8px']);
  });

  it('в SCSS не считает строчный комментарий, а в TS не принимает URL за комментарий', () => {
    expect(findRawDesignValues('a { // 8px и #fff\n  margin: 0;\n}', true)).toEqual([]);
    expect(findRawDesignValues("const url = 'https://x.example'; const w = '8px';")).toEqual([
      'строка 1: размер 8px',
    ]);
  });
});

describe('исходники админки', () => {
  const root = process.getBuiltinModule('node:path').join(process.cwd(), 'src');
  const files = listSources(root);
  const fs = process.getBuiltinModule('node:fs');
  const path = process.getBuiltinModule('node:path');
  const relative = files.map((file) => path.relative(root, file).split(path.sep).join('/'));

  it('сканируют стили, шаблоны и код, а не пустой набор', () => {
    expect(relative).toContain('styles/_theme.scss');
    expect(relative).toContain('app/shell/shell.component.scss');
    expect(relative).toContain('app/shell/shell.component.html');
    expect(relative).toContain('app/app.component.ts');
    expect(relative).toContain('index.html');
    expect(relative.some((file) => file.endsWith('.spec.ts'))).toBe(false);
  });

  it('не содержат hex/rgb/hsl-цветов и сырых px вне токенов', () => {
    const violations = files.flatMap((file, index) =>
      findRawDesignValues(fs.readFileSync(file, 'utf8'), file.endsWith('.scss')).map(
        (violation) => `${relative[index] ?? file}, ${violation}`,
      ),
    );

    expect(violations).toEqual([]);
  });
});
