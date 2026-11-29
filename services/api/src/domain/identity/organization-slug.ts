const SLUG_BASE_MAX_LENGTH = 40;
const SLUG_FALLBACK_BASE = 'org';

/**
 * Builds a URL-safe organization slug from the Latin letters and digits of the name, joined by
 * dashes, followed by the unique `suffix`. A name with none (for example Cyrillic only) falls back
 * to `org`.
 */
export function buildOrganizationSlug(name: string, suffix: string): string {
  const base = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_BASE_MAX_LENGTH)
    .replace(/-+$/, '');
  return `${base.length > 0 ? base : SLUG_FALLBACK_BASE}-${suffix}`;
}
