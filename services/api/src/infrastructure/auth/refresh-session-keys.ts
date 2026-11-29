export const FAMILY_KEY_PREFIX = 'refresh:family:';
export const USER_KEY_PREFIX = 'refresh:user:';

/**
 * Key of the family hash with fields `user`, `cur`, `prev`, `rotatedAt` (epoch ms); it expires with
 * the family.
 */
export function familyKey(familyId: string): string {
  return `${FAMILY_KEY_PREFIX}${familyId}`;
}

/**
 * Key of the set of one user's family ids; the Lua scripts build the same names from these
 * prefixes.
 */
export function userFamiliesKey(userId: string): string {
  return `${USER_KEY_PREFIX}${userId}`;
}
