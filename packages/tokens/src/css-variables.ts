const CSS_VARIABLE_PREFIX = '--ob-';
const TOKEN_NAME_PATTERN = /^[a-z0-9-]+$/;
const FORBIDDEN_VALUE_PATTERN = /[;{}\r\n]/;

export class InvalidTokenNameError extends Error {
  constructor(name: string) {
    super(`Invalid design token name "${name}": allowed characters are [a-z0-9-]`);
    this.name = 'InvalidTokenNameError';
  }
}

export class InvalidTokenValueError extends Error {
  constructor(name: string) {
    super(`Invalid value for design token "${name}": ";", "{", "}" and line breaks are forbidden`);
    this.name = 'InvalidTokenValueError';
  }
}

function assertTokenName(name: string): void {
  if (!TOKEN_NAME_PATTERN.test(name)) {
    throw new InvalidTokenNameError(name);
  }
}

/**
 * Renders one `--ob-<prefix>-<name>: <value>;` declaration per token, joined by line breaks. Names
 * and values are validated so a token can never close its declaration or rule.
 */
export function toCssVariables(tokens: Readonly<Record<string, string>>, prefix = ''): string {
  if (prefix !== '') assertTokenName(prefix);
  const namePrefix = prefix === '' ? '' : `${prefix}-`;
  return Object.entries(tokens)
    .map(([name, value]) => {
      assertTokenName(name);
      if (FORBIDDEN_VALUE_PATTERN.test(value)) throw new InvalidTokenValueError(name);
      return `${CSS_VARIABLE_PREFIX}${namePrefix}${name}: ${value};`;
    })
    .join('\n');
}

export function cssVar(name: string): string {
  assertTokenName(name);
  return `var(${CSS_VARIABLE_PREFIX}${name})`;
}
