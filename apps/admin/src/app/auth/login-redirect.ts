/** URL of the shared API login page, which returns the user to `currentHref` after login. */
export function buildLoginUrl(apiOrigin: string, currentHref: string): string {
  return `${apiOrigin}/auth/login?redirect=${encodeURIComponent(currentHref)}`;
}
