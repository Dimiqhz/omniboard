import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { REPOSITORY_ROOT } from './support/stand.ts';

const execFileAsync = promisify(execFile);
const SEED_OUTPUT_LIMIT_BYTES = 10 * 1024 * 1024;
const FAILURE_OUTPUT_TAIL_CHARS = 4_000;

function failureOutputOf(error: unknown): string {
  if (error instanceof Error && 'stderr' in error && typeof error.stderr === 'string') {
    return error.stderr.slice(-FAILURE_OUTPUT_TAIL_CHARS);
  }
  return error instanceof Error ? error.message : 'no output';
}

/**
 * Applies migrations and reseeds the demo organization via `npm run seed`; other organizations are
 * untouched.
 */
export default async function globalSetup(): Promise<void> {
  try {
    await execFileAsync('npm', ['run', 'seed'], {
      cwd: REPOSITORY_ROOT,
      env: process.env,
      maxBuffer: SEED_OUTPUT_LIMIT_BYTES,
    });
  } catch (error) {
    throw new Error(`npm run seed failed:\n${failureOutputOf(error)}`, { cause: error });
  }
}
