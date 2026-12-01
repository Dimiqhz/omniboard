import type { AuthEnvironment } from '../auth/auth-environment';

/** Dependencies the store passes to thunks and `baseQuery`; replaceable as a whole. */
export interface AppExtra {
  readonly environment: AuthEnvironment;
}

export class MissingAppExtraError extends Error {
  constructor() {
    super('Store создан без окружения: передайте extraArgument { environment } в createAppStore.');
    this.name = 'MissingAppExtraError';
  }
}

function isAppExtra(extra: unknown): extra is AppExtra {
  if (typeof extra !== 'object' || extra === null || !('environment' in extra)) return false;
  const { environment } = extra;
  return (
    typeof environment === 'object' &&
    environment !== null &&
    'apiOrigin' in environment &&
    'fetch' in environment &&
    'redirect' in environment &&
    'currentHref' in environment
  );
}

/** Validates the shape of `extra`, which `baseQuery` receives as `unknown`. */
export function readAppExtra(extra: unknown): AppExtra {
  if (!isAppExtra(extra)) throw new MissingAppExtraError();
  return extra;
}
