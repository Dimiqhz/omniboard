import { FormControl, FormGroup } from '@angular/forms';
import {
  PERMISSION_ACTIONS,
  PERMISSION_SECTIONS,
  type Permission,
  type PermissionAction,
  type PermissionSection,
} from '@omniboard/contracts';

export type PermissionRowGroup = FormGroup<Record<PermissionAction, FormControl<boolean>>>;
export type PermissionMatrixGroup = FormGroup<Record<PermissionSection, PermissionRowGroup>>;

function buildRow(
  section: PermissionSection,
  granted: ReadonlySet<Permission>,
): PermissionRowGroup {
  const controls = Object.fromEntries(
    PERMISSION_ACTIONS.map((action) => [
      action,
      new FormControl(granted.has(`${section}:${action}`), { nonNullable: true }),
    ]),
  ) as Record<PermissionAction, FormControl<boolean>>;
  return new FormGroup(controls);
}

/**
 * Builds the 7 × 4 permission matrix from `contracts`: a group per section and a checkbox per
 * action.
 */
export function buildPermissionMatrix(initial: readonly Permission[]): PermissionMatrixGroup {
  const granted = new Set(initial);
  const rows = Object.fromEntries(
    PERMISSION_SECTIONS.map((section) => [section, buildRow(section, granted)]),
  ) as Record<PermissionSection, PermissionRowGroup>;
  return new FormGroup(rows);
}

export type PermissionMatrixValue = Readonly<
  Record<PermissionSection, Readonly<Record<PermissionAction, boolean>>>
>;

/** Selected permissions in matrix order, which is the order of `PERMISSIONS`. */
export function permissionsOf(value: PermissionMatrixValue): Permission[] {
  return PERMISSION_SECTIONS.flatMap((section) =>
    PERMISSION_ACTIONS.filter((action) => value[section][action]).map(
      (action): Permission => `${section}:${action}`,
    ),
  );
}
