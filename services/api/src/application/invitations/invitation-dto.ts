import type { Invitation } from '@omniboard/contracts';
import type { InvitationRecord } from '../members/access-unit-of-work.port.js';

export function toInvitationDto(record: InvitationRecord): Invitation {
  return {
    id: record.id,
    email: record.email,
    role: record.role,
    customRoleId: record.customRoleId,
    createdAt: record.createdAt.toISOString(),
    expiresAt: record.expiresAt.toISOString(),
  };
}
