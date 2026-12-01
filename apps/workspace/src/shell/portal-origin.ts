import { parseApiOrigin } from '../auth/api-origin';

/**
 * Parses the admin origin from `VITE_ADMIN_ORIGIN`. Returns null if unset or invalid, so no
 * unverified address is offered.
 */
export function parseAdminOrigin(raw: string | undefined): string | null {
  try {
    return parseApiOrigin(raw);
  } catch {
    return null;
  }
}
