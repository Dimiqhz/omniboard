import { parseApiOrigin } from './api-origin';

/** Everything the login flow takes from the browser, replaceable as a whole in tests. */
export interface AuthEnvironment {
  readonly apiOrigin: string;
  readonly fetch: typeof fetch;
  readonly currentHref: () => string;
  readonly redirect: (url: string) => void;
}

export function createBrowserAuthEnvironment(rawApiOrigin: string | undefined): AuthEnvironment {
  return {
    apiOrigin: parseApiOrigin(rawApiOrigin),
    fetch: (input, init) => window.fetch(input, init),
    currentHref: () => window.location.href,
    redirect: (url) => {
      window.location.assign(url);
    },
  };
}
