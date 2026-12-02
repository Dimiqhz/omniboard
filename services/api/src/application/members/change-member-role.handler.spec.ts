import { ROLE_PERMISSIONS } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidRoleAssignmentError } from '../../domain/errors/invalid-role-assignment.error.js';
import { LastOwnerRequiredError } from '../../domain/errors/last-owner-required.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  ADMIN_ID,
  MEMBER_ID,
  OUTSIDER_ID,
  OWNER_ID,
  SECOND_OWNER_ID,
  TEST_ORGANIZATION_ID,
  TEST_ROLE_ID,
  VIEWER_ID,
  createAccessTestKit,
} from '../testing/access-test-kit.fake.js';
import { ChangeMemberRoleCommand } from './change-member-role.command.js';
import { ChangeMemberRoleHandler } from './change-member-role.handler.js';

function setup() {
  const kit = createAccessTestKit();
  const handler = new ChangeMemberRoleHandler(kit.unitOfWork, kit.eventBus);
  const change = (actorId: string, userId: string, body: ChangeMemberRoleCommand['change']) =>
    handler.execute(new ChangeMemberRoleCommand(TEST_ORGANIZATION_ID, actorId, userId, body));
  return { kit, change };
}

describe('ChangeMemberRoleHandler', () => {
  it('changes the role and answers with the member', async () => {
    const { kit, change } = setup();

    const member = await change(ADMIN_ID, MEMBER_ID, { role: 'viewer' });

    expect(member).toMatchObject({ userId: MEMBER_ID, role: 'viewer', customRole: null });
    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, MEMBER_ID)).toBe('viewer');
  });

  it('publishes MemberAccessChanged for the member, after the commit', async () => {
    const { kit, change } = setup();

    await change(OWNER_ID, MEMBER_ID, { role: 'admin' });

    expect(kit.eventBus.published).toEqual([
      new MemberAccessChanged(TEST_ORGANIZATION_ID, MEMBER_ID),
    ]);
  });

  it('locks the organization before it touches memberships', async () => {
    const { kit, change } = setup();

    await change(OWNER_ID, MEMBER_ID, { role: 'viewer' });

    expect(kit.store.lockLog).toEqual([TEST_ORGANIZATION_ID]);
  });

  describe('custom roles', () => {
    it('gives a member a custom role of the organization', async () => {
      const { kit, change } = setup();
      const roleId = kit.addRole(['board:view', 'users:view']);

      const member = await change(ADMIN_ID, MEMBER_ID, { customRoleId: roleId });

      expect(member.customRole).toEqual({ id: roleId, name: 'Аналитик' });
      expect(kit.store.customRoleIdOf(TEST_ORGANIZATION_ID, MEMBER_ID)).toBe(roleId);
    });

    it('clears the custom role with null and keeps the system role', async () => {
      const { kit, change } = setup();
      const roleId = kit.addRole(['board:view']);
      kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', roleId);

      const member = await change(ADMIN_ID, MEMBER_ID, { customRoleId: null });

      expect(member).toMatchObject({ role: 'member', customRole: null });
    });

    it('drops the custom role when only the system role changes', async () => {
      const { kit, change } = setup();
      const roleId = kit.addRole(['board:view']);
      kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', roleId);

      await change(ADMIN_ID, MEMBER_ID, { role: 'viewer' });

      expect(kit.store.customRoleIdOf(TEST_ORGANIZATION_ID, MEMBER_ID)).toBeNull();
    });

    it('refuses a custom role on an admin: admin is a system role', async () => {
      const { kit, change } = setup();
      const roleId = kit.addRole(['board:view']);

      await expect(
        change(OWNER_ID, MEMBER_ID, { role: 'admin', customRoleId: roleId }),
      ).rejects.toThrow(InvalidRoleAssignmentError);
    });

    it('refuses a custom role of another organization as if it did not exist', async () => {
      const { kit, change } = setup();
      kit.store.addOrganization('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
      kit.store.addRole('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', {
        id: TEST_ROLE_ID,
        name: 'Чужая',
        nameNormalized: 'чужая',
        permissions: ['board:view'],
        createdAt: new Date(),
      });

      await expect(change(ADMIN_ID, MEMBER_ID, { customRoleId: TEST_ROLE_ID })).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('who may do what', () => {
    it('lets an owner make an owner', async () => {
      const { kit, change } = setup();

      await change(OWNER_ID, MEMBER_ID, { role: 'owner' });

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, MEMBER_ID)).toBe('owner');
    });

    it('refuses an admin who makes an owner, and changes nothing', async () => {
      const { kit, change } = setup();

      await expect(change(ADMIN_ID, MEMBER_ID, { role: 'owner' })).rejects.toThrow(ForbiddenError);

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, MEMBER_ID)).toBe('member');
      expect(kit.eventBus.published).toEqual([]);
    });

    it('refuses an admin who demotes an owner', async () => {
      const { kit, change } = setup();
      kit.store.addMember(TEST_ORGANIZATION_ID, SECOND_OWNER_ID, 'owner');

      await expect(change(ADMIN_ID, SECOND_OWNER_ID, { role: 'member' })).rejects.toThrow(
        ForbiddenError,
      );

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, SECOND_OWNER_ID)).toBe('owner');
    });

    it('refuses a member with users:update who would hand out an admin role', async () => {
      const { kit, change } = setup();
      const roleId = kit.addRole(['board:view', 'users:view', 'users:update']);
      kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', roleId);

      await expect(change(MEMBER_ID, VIEWER_ID, { role: 'admin' })).rejects.toThrow(ForbiddenError);

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, VIEWER_ID)).toBe('viewer');
    });

    it('refuses a member with users:update who would take a custom role wider than their own', async () => {
      const { kit, change } = setup();
      const ownRole = kit.addRole(['board:view', 'users:view', 'users:update']);
      const wideRole = kit.addRole(
        ['board:view', 'billing:view', 'billing:update'],
        'Финансы',
        TEST_ROLE_ID.replace(/1$/, '2'),
      );
      kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', ownRole);

      await expect(change(MEMBER_ID, MEMBER_ID, { customRoleId: wideRole })).rejects.toThrow(
        ForbiddenError,
      );
    });

    it('refuses to change someone who holds more than the actor', async () => {
      const { kit, change } = setup();
      const ownRole = kit.addRole(['board:view', 'users:view', 'users:update']);
      kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', ownRole);

      await expect(change(MEMBER_ID, ADMIN_ID, { role: 'viewer' })).rejects.toThrow(ForbiddenError);

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, ADMIN_ID)).toBe('admin');
    });

    it('lets that member lower someone to a role within their own permissions', async () => {
      const { kit, change } = setup();
      const ownRole = kit.addRole([...ROLE_PERMISSIONS.member, 'users:view', 'users:update']);
      kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', ownRole);

      await expect(change(MEMBER_ID, VIEWER_ID, { role: 'member' })).resolves.toMatchObject({
        role: 'member',
      });
    });

    it('refuses an actor who is no longer a member, as a refusal', async () => {
      const { change } = setup();

      await expect(change(OUTSIDER_ID, MEMBER_ID, { role: 'viewer' })).rejects.toThrow(
        ForbiddenError,
      );
    });

    it('does not find a user who is not a member', async () => {
      const { change } = setup();

      await expect(change(OWNER_ID, OUTSIDER_ID, { role: 'viewer' })).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('the last owner', () => {
    it('cannot demote themselves when they are the only owner', async () => {
      const { kit, change } = setup();

      await expect(change(OWNER_ID, OWNER_ID, { role: 'admin' })).rejects.toThrow(
        LastOwnerRequiredError,
      );

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, OWNER_ID)).toBe('owner');
      expect(kit.eventBus.published).toEqual([]);
    });

    it('can demote an owner when another one stays', async () => {
      const { kit, change } = setup();
      kit.store.addMember(TEST_ORGANIZATION_ID, SECOND_OWNER_ID, 'owner');

      await change(OWNER_ID, SECOND_OWNER_ID, { role: 'admin' });

      expect(kit.store.roleOf(TEST_ORGANIZATION_ID, SECOND_OWNER_ID)).toBe('admin');
    });

    it('keeps an owner an owner when the request says owner again', async () => {
      const { change } = setup();

      await expect(change(OWNER_ID, OWNER_ID, { role: 'owner' })).resolves.toMatchObject({
        role: 'owner',
      });
    });
  });
});
