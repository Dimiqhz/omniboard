import type { Role } from '@omniboard/contracts';

export interface RoleDirectory {
  /**
   * Returns the organization's roles ordered by name, each with the number of members holding it.
   */
  list(organizationId: string): Promise<readonly Role[]>;

  /** `exceptRoleId` excludes the role being edited, so it does not clash with its own name. */
  isNameAvailable(
    organizationId: string,
    nameNormalized: string,
    exceptRoleId: string | undefined,
  ): Promise<boolean>;
}

export const ROLE_DIRECTORY = Symbol('ROLE_DIRECTORY');
