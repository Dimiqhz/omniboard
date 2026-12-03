export interface RefreshFamilyStart {
  readonly familyId: string;
  readonly userId: string;
  /** SHA-256 of the first token's secret. */
  readonly secretHash: string;
  readonly now: Date;
}

/**
 * Outcome of presenting a token: `rotated` (it was current; the new one is stored) or `grace`
 * (previous token within `REFRESH_REUSE_GRACE_MS` of rotation; nothing changed). `reuse` (previous
 * token later, or one never issued in this family) means the family has been revoked; `missing`
 * means no such family.
 */
export type RefreshRotation =
  | { readonly outcome: 'rotated'; readonly userId: string }
  | { readonly outcome: 'grace'; readonly userId: string }
  | { readonly outcome: 'reuse' }
  | { readonly outcome: 'missing' };

/**
 * Token families by id, holding current and previous secret hashes and living
 * `REFRESH_TOKEN_TTL_SECONDS` from the last rotation. `rotate` is atomic: concurrent callers with
 * the same token get `rotated` and `grace`, never two `rotated`.
 */
export interface RefreshSessionStore {
  start(family: RefreshFamilyStart): Promise<void>;

  rotate(
    familyId: string,
    presentedHash: string,
    newHash: string,
    now: Date,
  ): Promise<RefreshRotation>;

  /** Idempotent: an unknown family is not an error. */
  revokeFamily(familyId: string): Promise<void>;

  /** Revokes every session family of the user. */
  revokeAllForUser(userId: string): Promise<void>;
}

export const REFRESH_SESSION_STORE = Symbol('REFRESH_SESSION_STORE');
