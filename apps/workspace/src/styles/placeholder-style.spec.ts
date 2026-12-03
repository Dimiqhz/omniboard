interface NodeFs {
  readonly readFileSync: (path: string, encoding: 'utf8') => string;
}

const BASE_CSS = 'src/styles/base.css';
const PLACEHOLDER_RULE = /(^|[}\s,])::placeholder\s*\{([^}]*)\}/g;

async function placeholderDeclarations(): Promise<string[]> {
  const { readFileSync } = await vi.importActual<NodeFs>('node:fs');
  const source = readFileSync(BASE_CSS, 'utf8');
  return [...source.matchAll(PLACEHOLDER_RULE)].map((match) => match[2] ?? '');
}

describe('base.css', () => {
  it('styles every placeholder with the muted text token at full opacity', async () => {
    const declarations = await placeholderDeclarations();

    expect(declarations).toHaveLength(1);
    expect(declarations[0]).toMatch(/color:\s*var\(--ob-color-text-muted\)\s*;/);
    expect(declarations[0]).toMatch(/opacity:\s*1\s*;/);
  });
});
