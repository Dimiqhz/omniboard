import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ESLint, type Linter } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

const LINT_TIMEOUT_MS = 180_000;
const REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REAL_DOMAIN_FILE = fileURLToPath(new URL('./domain/card/card.ts', import.meta.url));
const NEST_IMPORT = "import '@nestjs/common';\n";
const APPLICATION_IMPORT = "import '../../application/x.js';\n";
const RULE_ID = 'no-restricted-imports';

function restrictedImports(messages: readonly Linter.LintMessage[]): readonly string[] {
  return messages.filter((message) => message.ruleId === RULE_ID).map((message) => message.message);
}

describe('layer boundaries (ESLint, real files)', () => {
  let eslint: ESLint;

  beforeAll(() => {
    eslint = new ESLint({ cwd: REPOSITORY_ROOT });
  });

  it(
    'finds no restricted import in the real domain and application files',
    async () => {
      const results = await eslint.lintFiles([
        'services/api/src/domain/**/*.ts',
        'services/api/src/application/**/*.ts',
      ]);

      expect(results.length).toBeGreaterThan(0);
      const violations = results.flatMap((result) =>
        result.messages
          .filter((message) => message.ruleId === RULE_ID)
          .map((message) => `${result.filePath}:${String(message.line)} ${message.message}`),
      );
      expect(violations).toEqual([]);
    },
    LINT_TIMEOUT_MS,
  );

  it(
    'configures no-restricted-imports as an error for a real domain file',
    async () => {
      const config = (await eslint.calculateConfigForFile(REAL_DOMAIN_FILE)) as Linter.Config;

      const setting = config.rules?.[RULE_ID];
      const severity = Array.isArray(setting) ? setting[0] : setting;
      expect(severity === 2 || severity === 'error').toBe(true);
    },
    LINT_TIMEOUT_MS,
  );

  it(
    'reports exactly the Nest and application imports added to a real domain file',
    async () => {
      const source = await readFile(REAL_DOMAIN_FILE, 'utf8');

      const [result] = await eslint.lintText(NEST_IMPORT + APPLICATION_IMPORT + source, {
        filePath: REAL_DOMAIN_FILE,
      });

      expect(result?.messages.filter((message) => message.severity === 2)).toHaveLength(2);
      expect(restrictedImports(result?.messages ?? [])).toEqual([
        expect.stringMatching(
          /^'@nestjs\/common' import is restricted.*domain не зависит от Nest\.$/,
        ),
        expect.stringMatching(
          /^'\.\.\/\.\.\/application\/x\.js' import is restricted.*domain не импортирует внешние слои\.$/,
        ),
      ]);
    },
    LINT_TIMEOUT_MS,
  );

  it(
    'reports nothing for the real domain file itself',
    async () => {
      const source = await readFile(REAL_DOMAIN_FILE, 'utf8');

      const [result] = await eslint.lintText(source, { filePath: REAL_DOMAIN_FILE });

      expect(result?.messages.filter((message) => message.severity === 2)).toEqual([]);
    },
    LINT_TIMEOUT_MS,
  );
});
