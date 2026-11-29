export class InvalidApiOriginError extends Error {
  constructor() {
    super('VITE_API_ORIGIN должен быть origin вида http(s)://хост[:порт] без пути.');
    this.name = 'InvalidApiOriginError';
  }
}

/**
 * Accepts only a bare http(s) origin (scheme, host, port), without path, query, hash or userinfo.
 */
export function parseApiOrigin(raw: string | undefined): string {
  if (raw === undefined) throw new InvalidApiOriginError();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new InvalidApiOriginError();
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new InvalidApiOriginError();
  if (url.origin !== raw) throw new InvalidApiOriginError();
  return url.origin;
}
