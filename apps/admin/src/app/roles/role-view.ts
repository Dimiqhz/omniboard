import type { Permission } from '@omniboard/contracts';

/** A role as displayed: system (read-only) or custom; `id: null` is a new, unsaved role. */
export interface RoleView {
  /** List key: `system:<role>`, a custom role id, or `new`. */
  readonly key: string;
  readonly id: string | null;
  readonly name: string;
  readonly permissions: readonly Permission[];
  readonly isSystem: boolean;
  /** `null` means the count is unknown (the API does not count system roles). */
  readonly memberCount: number | null;
}
