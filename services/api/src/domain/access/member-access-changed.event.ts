/**
 * A member's access in an organization changed (role, custom role or its permissions), or they left
 * it.
 */
export class MemberAccessChanged {
  constructor(
    readonly organizationId: string,
    readonly userId: string,
  ) {}
}
