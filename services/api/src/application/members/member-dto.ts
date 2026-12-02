import type { Member } from '@omniboard/contracts';
import type { MemberRecord } from './access-unit-of-work.port.js';

export function toMemberDto(record: MemberRecord, customRoleName: string | null): Member {
  return {
    userId: record.userId,
    email: record.email,
    displayName: record.displayName,
    role: record.role,
    customRole:
      record.customRoleId === null || customRoleName === null
        ? null
        : { id: record.customRoleId, name: customRoleName },
    joinedAt: record.joinedAt.toISOString(),
  };
}
