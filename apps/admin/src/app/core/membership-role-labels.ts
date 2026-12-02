import type { MembershipRole } from '@omniboard/contracts';

/** Display names of the system roles. */
export const MEMBERSHIP_ROLE_LABELS: Readonly<Record<MembershipRole, string>> = {
  owner: 'Владелец',
  admin: 'Администратор',
  member: 'Участник',
  viewer: 'Наблюдатель',
};
