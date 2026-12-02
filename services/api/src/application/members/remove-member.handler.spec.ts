import { describe, expect, it } from 'vitest';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { LastOwnerRequiredError } from '../../domain/errors/last-owner-required.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  ADMIN_ID,
  MEMBER_ID,
  OUTSIDER_ID,
  OWNER_ID,
  SECOND_OWNER_ID,
  TEST_ORGANIZATION_ID,
  VIEWER_ID,
  createAccessTestKit,
} from '../testing/access-test-kit.fake.js';
import { RemoveMemberCommand } from './remove-member.command.js';
import { RemoveMemberHandler } from './remove-member.handler.js';

function setup() {
  const kit = createAccessTestKit();
  const handler = new RemoveMemberHandler(kit.unitOfWork, kit.eventBus);
  const remove = (actorId: string, userId: string) =>
    handler.execute(new RemoveMemberCommand(TEST_ORGANIZATION_ID, actorId, userId));
  return { kit, remove };
}

describe('RemoveMemberHandler', () => {
  it('removes the membership and publishes MemberAccessChanged', async () => {
    const { kit, remove } = setup();

    await remove(ADMIN_ID, VIEWER_ID);

    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, VIEWER_ID)).toBeUndefined();
    expect(kit.eventBus.published).toEqual([
      new MemberAccessChanged(TEST_ORGANIZATION_ID, VIEWER_ID),
    ]);
  });

  it('refuses to remove the only owner, also when they remove themselves', async () => {
    const { kit, remove } = setup();

    await expect(remove(OWNER_ID, OWNER_ID)).rejects.toThrow(LastOwnerRequiredError);

    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, OWNER_ID)).toBe('owner');
    expect(kit.eventBus.published).toEqual([]);
  });

  it('removes one of two owners', async () => {
    const { kit, remove } = setup();
    kit.store.addMember(TEST_ORGANIZATION_ID, SECOND_OWNER_ID, 'owner');

    await remove(OWNER_ID, SECOND_OWNER_ID);

    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, SECOND_OWNER_ID)).toBeUndefined();
  });

  it('refuses an admin who removes an owner', async () => {
    const { kit, remove } = setup();
    kit.store.addMember(TEST_ORGANIZATION_ID, SECOND_OWNER_ID, 'owner');

    await expect(remove(ADMIN_ID, SECOND_OWNER_ID)).rejects.toThrow(ForbiddenError);

    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, SECOND_OWNER_ID)).toBe('owner');
  });

  it('refuses a member with a narrow custom role who removes an admin', async () => {
    const { kit, remove } = setup();
    const roleId = kit.addRole(['board:view', 'users:view', 'users:delete']);
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', roleId);

    await expect(remove(MEMBER_ID, ADMIN_ID)).rejects.toThrow(ForbiddenError);
  });

  it('lets a member leave: someone who removes themselves does not hold more than themselves', async () => {
    const { kit, remove } = setup();

    await remove(VIEWER_ID, VIEWER_ID);

    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, VIEWER_ID)).toBeUndefined();
  });

  it('does not find someone who is not a member', async () => {
    const { remove } = setup();

    await expect(remove(OWNER_ID, OUTSIDER_ID)).rejects.toThrow(NotFoundError);
  });

  it('refuses an actor who is not a member of the organization', async () => {
    const { remove } = setup();

    await expect(remove(OUTSIDER_ID, VIEWER_ID)).rejects.toThrow(ForbiddenError);
  });
});
