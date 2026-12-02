import { actionOf, sectionOf, type PermissionDependencyViolation } from '@omniboard/contracts';
import { PERMISSION_ACTION_LABELS, PERMISSION_SECTION_LABELS } from './permission-labels';

/** Russian message saying that a permission requires viewing the same section to be enabled. */
export function describePermissionViolation(violation: PermissionDependencyViolation): string {
  const action = PERMISSION_ACTION_LABELS[actionOf(violation.permission)];
  const section = PERMISSION_SECTION_LABELS[sectionOf(violation.requires)];
  return `${action} требует просмотра: включите просмотр раздела «${section}»`;
}
