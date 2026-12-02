import type { Role } from '@omniboard/contracts';
import type { RoleRecord } from '../members/access-unit-of-work.port.js';

export function toRoleDto(record: RoleRecord, memberCount: number): Role {
  return {
    id: record.id,
    name: record.name,
    permissions: [...record.permissions],
    memberCount,
    createdAt: record.createdAt.toISOString(),
  };
}
