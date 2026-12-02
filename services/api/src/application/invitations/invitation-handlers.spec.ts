import { describe, expect, it } from 'vitest';
import { hashInvitationToken, INVITATION_TTL_MS } from '../../domain/access/invitation-token.js';
import { AlreadyMemberError } from '../../domain/errors/already-member.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidRoleAssignmentError } from '../../domain/errors/invalid-role-assignment.error.js';
import { InvitationInvalidError } from '../../domain/errors/invitation-invalid.error.js';
import { PlanLimitExceededError } from '../../domain/errors/plan-limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  ADMIN_ID,
  MEMBER_ID,
  OUTSIDER_ID,
  OWNER_ID,
  TEST_ORGANIZATION_ID,
  VIEWER_ID,
  createAccessTestKit,
} from '../testing/access-test-kit.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { AcceptInvitationCommand } from './accept-invitation.command.js';
import { AcceptInvitationHandler } from './accept-invitation.handler.js';
import { CreateInvitationCommand } from './create-invitation.command.js';
import { CreateInvitationHandler } from './create-invitation.handler.js';
import { RevokeInvitationCommand } from './revoke-invitation.command.js';
import { RevokeInvitationHandler } from './revoke-invitation.handler.js';

const INVITED_EMAIL = 'new.colleague@example.com';

function setup() {
  const kit = createAccessTestKit();
  const invite = (
    actorId: string,
    body: CreateInvitationCommand['invitation'] = { email: INVITED_EMAIL, role: 'member' },
  ) =>
    new CreateInvitationHandler(kit.unitOfWork, kit.ids, kit.clock).execute(
      new CreateInvitationCommand(TEST_ORGANIZATION_ID, actorId, body),
    );
  const accept = (userId: string, token: string) =>
    new AcceptInvitationHandler(kit.unitOfWork, kit.clock).execute(
      new AcceptInvitationCommand(userId, token),
    );
  const revoke = (actorId: string, invitationId: string) =>
    new RevokeInvitationHandler(kit.unitOfWork).execute(
      new RevokeInvitationCommand(TEST_ORGANIZATION_ID, actorId, invitationId),
    );
  const guest = '30000000-0000-4000-8000-000000000001';
  kit.store.addUser(guest, INVITED_EMAIL);
  return { kit, invite, accept, revoke, guest };
}

describe('CreateInvitationHandler', () => {
  it('stores the hash of the token and returns the token once', async () => {
    const { kit, invite } = setup();

    const created = await invite(ADMIN_ID);

    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = [...kit.store.invitations.values()];
    expect(stored).toHaveLength(1);
    expect(stored[0]?.tokenHash).toBe(hashInvitationToken(created.token));
    expect(JSON.stringify(stored)).not.toContain(created.token);
    expect(created.invitation).toEqual({
      id: SequentialIdGenerator.idAt(1),
      email: INVITED_EMAIL,
      role: 'member',
      customRoleId: null,
      createdAt: kit.clock.now().toISOString(),
      expiresAt: new Date(kit.clock.now().getTime() + INVITATION_TTL_MS).toISOString(),
    });
  });

  it('does not put the token or its hash in the invitation it describes', async () => {
    const { invite } = setup();

    const created = await invite(ADMIN_ID);

    expect(Object.keys(created.invitation).sort()).toEqual(
      ['createdAt', 'customRoleId', 'email', 'expiresAt', 'id', 'role'].sort(),
    );
  });

  it('replaces the open invitation of the same email: the old link stops working', async () => {
    const { kit, invite, accept, guest } = setup();
    const first = await invite(ADMIN_ID);
    const second = await invite(ADMIN_ID);

    expect(kit.store.invitations.size).toBe(1);
    await expect(accept(guest, first.token)).rejects.toThrow(InvitationInvalidError);
    await expect(accept(guest, second.token)).resolves.toBeDefined();
  });

  it('refuses an email that already belongs to a member', async () => {
    const { kit, invite } = setup();
    kit.store.addUser(MEMBER_ID, 'member@example.com');

    await expect(invite(ADMIN_ID, { email: 'member@example.com', role: 'viewer' })).rejects.toThrow(
      AlreadyMemberError,
    );
  });

  it('refuses a custom role on an admin invitation', async () => {
    const { kit, invite } = setup();
    const roleId = kit.addRole(['board:view']);

    await expect(
      invite(OWNER_ID, { email: INVITED_EMAIL, role: 'admin', customRoleId: roleId }),
    ).rejects.toThrow(InvalidRoleAssignmentError);
  });

  it('refuses a custom role of another organization as if it did not exist', async () => {
    const { invite } = setup();

    await expect(
      invite(ADMIN_ID, {
        email: INVITED_EMAIL,
        role: 'member',
        customRoleId: '20000000-0000-4000-8000-0000000000ff',
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it('refuses to invite into a role wider than the inviter holds', async () => {
    const { kit, invite } = setup();
    const ownRole = kit.addRole(['board:view', 'users:view', 'users:create']);
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', ownRole);

    await expect(invite(MEMBER_ID, { email: INVITED_EMAIL, role: 'admin' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(kit.store.invitations.size).toBe(0);
  });

  it('refuses an inviter who is not a member', async () => {
    const { invite } = setup();

    await expect(invite(OUTSIDER_ID)).rejects.toThrow(ForbiddenError);
  });
});

describe('AcceptInvitationHandler', () => {
  it('makes the invited user a member with the invited role and spends the invitation', async () => {
    const { kit, invite, accept, guest } = setup();
    const roleId = kit.addRole(['board:view']);
    const { token } = await invite(ADMIN_ID, {
      email: INVITED_EMAIL,
      role: 'viewer',
      customRoleId: roleId,
    });

    const accepted = await accept(guest, token);

    expect(accepted).toEqual({ organizationId: TEST_ORGANIZATION_ID, role: 'viewer' });
    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, guest)).toBe('viewer');
    expect(kit.store.customRoleIdOf(TEST_ORGANIZATION_ID, guest)).toBe(roleId);
    expect(kit.store.invitations.size).toBe(0);
  });

  it('works once: the second accept of the same token is invalid', async () => {
    const { kit, invite, accept, guest } = setup();
    const { token } = await invite(ADMIN_ID);
    await accept(guest, token);
    kit.store.membershipsOf(TEST_ORGANIZATION_ID).delete(guest);

    await expect(accept(guest, token)).rejects.toThrow(InvitationInvalidError);
  });

  it('is invalid for an account with another email, and the invitation stays open', async () => {
    const { kit, invite, accept } = setup();
    const { token } = await invite(ADMIN_ID);

    await expect(accept(OUTSIDER_ID, token)).rejects.toThrow(InvitationInvalidError);

    expect(kit.store.invitations.size).toBe(1);
    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, OUTSIDER_ID)).toBeUndefined();
  });

  it('is invalid for a token that was never issued', async () => {
    const { accept, guest } = setup();

    await expect(accept(guest, 'A'.repeat(43))).rejects.toThrow(InvitationInvalidError);
  });

  it('is valid a millisecond before the deadline', async () => {
    const { kit, invite, accept, guest } = setup();
    const { token } = await invite(ADMIN_ID);

    kit.clock.advanceMs(INVITATION_TTL_MS - 1);

    await expect(accept(guest, token)).resolves.toBeDefined();
  });

  it('is invalid at the deadline', async () => {
    const { kit, invite, accept, guest } = setup();
    const { token } = await invite(ADMIN_ID);

    kit.clock.advanceMs(INVITATION_TTL_MS);

    await expect(accept(guest, token)).rejects.toThrow(InvitationInvalidError);
    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, guest)).toBeUndefined();
  });

  it('is invalid for someone who already is a member', async () => {
    const { kit, invite, accept, guest } = setup();
    const { token } = await invite(ADMIN_ID);
    kit.store.addMember(TEST_ORGANIZATION_ID, guest, 'viewer');

    await expect(accept(guest, token)).rejects.toThrow(InvitationInvalidError);
  });

  it('answers every reason with the same error and message', async () => {
    const { kit, invite, accept, guest } = setup();
    const { token } = await invite(ADMIN_ID);
    const unknown = await accept(guest, 'B'.repeat(43)).catch((error: unknown) => error);
    const wrongUser = await accept(OUTSIDER_ID, token).catch((error: unknown) => error);
    kit.clock.advanceMs(INVITATION_TTL_MS);
    const expired = await accept(guest, token).catch((error: unknown) => error);

    for (const refusal of [wrongUser, expired]) {
      expect(refusal).toBeInstanceOf(InvitationInvalidError);
      expect((refusal as Error).message).toBe((unknown as Error).message);
    }
  });

  it('locks the organization before it reads who the user is', async () => {
    const { kit, invite, accept, guest } = setup();
    const { token } = await invite(ADMIN_ID);
    kit.store.lockLog.length = 0;

    await accept(guest, token);

    expect(kit.store.lockLog).toEqual([TEST_ORGANIZATION_ID]);
  });
});

describe('RevokeInvitationHandler', () => {
  it('withdraws the invitation: its token no longer works', async () => {
    const { kit, invite, accept, revoke, guest } = setup();
    const created = await invite(ADMIN_ID);

    await revoke(ADMIN_ID, created.invitation.id);

    expect(kit.store.invitations.size).toBe(0);
    await expect(accept(guest, created.token)).rejects.toThrow(InvitationInvalidError);
  });

  it('does not find an invitation that does not exist', async () => {
    const { revoke } = setup();

    await expect(revoke(ADMIN_ID, '40000000-0000-4000-8000-000000000001')).rejects.toThrow(
      NotFoundError,
    );
  });

  it('does not reach an invitation of another organization', async () => {
    const { kit, invite } = setup();
    const created = await invite(ADMIN_ID);
    kit.store.addOrganization('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    kit.store.addMember('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', OUTSIDER_ID, 'owner');

    await expect(
      new RevokeInvitationHandler(kit.unitOfWork).execute(
        new RevokeInvitationCommand(
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          OUTSIDER_ID,
          created.invitation.id,
        ),
      ),
    ).rejects.toThrow(NotFoundError);
    expect(kit.store.invitations.size).toBe(1);
  });
});

describe('seat limit of the plan', () => {
  const SECOND_EMAIL = 'second.colleague@example.com';

  /** The kit has four members, so a five-seat plan has one seat free. */
  function setupFreePlan() {
    const context = setup();
    context.kit.store.plans.set(TEST_ORGANIZATION_ID, {
      plan: 'free',
      seatCount: 5,
      billingPeriodStart: new Date('2026-11-01T00:00:00.000Z'),
    });
    return context;
  }

  it('lets the invitation for the last free seat through', async () => {
    const { invite } = setupFreePlan();

    await expect(invite(ADMIN_ID)).resolves.toBeDefined();
  });

  it('counts a pending invitation as a taken seat and refuses the next one', async () => {
    const { kit, invite } = setupFreePlan();
    await invite(ADMIN_ID);

    const refused = invite(ADMIN_ID, { email: SECOND_EMAIL, role: 'member' });

    await expect(refused).rejects.toThrow(PlanLimitExceededError);
    await expect(refused).rejects.toMatchObject({ resource: 'seats', limit: 5, plan: 'free' });
    expect(kit.store.invitations.size).toBe(1);
  });

  it('lets the same email be invited again at the limit: it takes no extra seat', async () => {
    const { kit, invite } = setupFreePlan();
    await invite(ADMIN_ID);

    await expect(invite(ADMIN_ID)).resolves.toBeDefined();

    expect(kit.store.invitations.size).toBe(1);
  });

  it('does not count an invitation that has expired', async () => {
    const { kit, invite } = setupFreePlan();
    await invite(ADMIN_ID);
    kit.clock.advanceMs(INVITATION_TTL_MS);

    await expect(invite(ADMIN_ID, { email: SECOND_EMAIL, role: 'member' })).resolves.toBeDefined();
  });

  it('limits by the seats bought, not by the seats the plan could hold', async () => {
    const { kit, invite } = setup();
    kit.store.plans.set(TEST_ORGANIZATION_ID, {
      plan: 'team',
      seatCount: 4,
      billingPeriodStart: new Date('2026-11-01T00:00:00.000Z'),
    });

    await expect(invite(ADMIN_ID)).rejects.toMatchObject({
      resource: 'seats',
      limit: 4,
      plan: 'team',
    });
  });

  it('takes the last free seat on accept: the invitation itself does not count against it', async () => {
    const { kit, invite, accept, guest } = setupFreePlan();
    const { token } = await invite(ADMIN_ID);

    await accept(guest, token);

    expect(kit.store.membershipsOf(TEST_ORGANIZATION_ID).size).toBe(5);
  });

  it('refuses accept when the seats were filled meanwhile, and keeps the invitation usable', async () => {
    const { kit, invite, accept, guest } = setupFreePlan();
    const { token } = await invite(ADMIN_ID);
    kit.store.addMember(TEST_ORGANIZATION_ID, '30000000-0000-4000-8000-000000000009', 'member');

    const refused = accept(guest, token);

    await expect(refused).rejects.toThrow(PlanLimitExceededError);
    expect(kit.store.roleOf(TEST_ORGANIZATION_ID, guest)).toBeUndefined();
    expect(kit.store.invitations.size).toBe(1);
    kit.store.membershipsOf(TEST_ORGANIZATION_ID).delete(VIEWER_ID);
    await expect(accept(guest, token)).resolves.toBeDefined();
  });

  it('answers an invalid token with the same 410 error on a full plan, not with the plan', async () => {
    const { kit, accept, guest } = setupFreePlan();
    kit.store.addMember(TEST_ORGANIZATION_ID, '30000000-0000-4000-8000-000000000009', 'member');

    await expect(accept(guest, 'x'.repeat(43))).rejects.toThrow(InvitationInvalidError);
  });
});
