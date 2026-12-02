import { describe, expect, it } from 'vitest';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { PermissionDependencyError } from '../../domain/errors/permission-dependency.error.js';
import { RoleInUseError } from '../../domain/errors/role-in-use.error.js';
import { RoleNameTakenError } from '../../domain/errors/role-name-taken.error.js';
import {
  ADMIN_ID,
  MEMBER_ID,
  OWNER_ID,
  TEST_ORGANIZATION_ID,
  TEST_ROLE_ID,
  createAccessTestKit,
} from '../testing/access-test-kit.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { CreateRoleCommand } from './create-role.command.js';
import { CreateRoleHandler } from './create-role.handler.js';
import { DeleteRoleCommand } from './delete-role.command.js';
import { DeleteRoleHandler } from './delete-role.handler.js';
import { UpdateRoleCommand } from './update-role.command.js';
import { UpdateRoleHandler } from './update-role.handler.js';

function setup() {
  const kit = createAccessTestKit();
  return {
    kit,
    create: (
      actorId: string,
      name: string,
      permissions: CreateRoleCommand['role']['permissions'],
    ) =>
      new CreateRoleHandler(kit.unitOfWork, kit.ids, kit.clock).execute(
        new CreateRoleCommand(TEST_ORGANIZATION_ID, actorId, { name, permissions }),
      ),
    update: (actorId: string, roleId: string, change: UpdateRoleCommand['change']) =>
      new UpdateRoleHandler(kit.unitOfWork, kit.eventBus).execute(
        new UpdateRoleCommand(TEST_ORGANIZATION_ID, actorId, roleId, change),
      ),
    remove: (actorId: string, roleId: string) =>
      new DeleteRoleHandler(kit.unitOfWork).execute(
        new DeleteRoleCommand(TEST_ORGANIZATION_ID, actorId, roleId),
      ),
  };
}

describe('CreateRoleHandler', () => {
  it('stores the role and answers with it, without members', async () => {
    const { kit, create } = setup();

    const role = await create(ADMIN_ID, 'Аналитик', ['board:view', 'users:view']);

    expect(role).toEqual({
      id: SequentialIdGenerator.idAt(1),
      name: 'Аналитик',
      permissions: ['board:view', 'users:view'],
      memberCount: 0,
      createdAt: kit.clock.now().toISOString(),
    });
    expect(kit.store.roles.get(role.id)?.nameNormalized).toBe('аналитик');
  });

  it('refuses a permission without the view of its section, and stores nothing', async () => {
    const { kit, create } = setup();

    await expect(create(ADMIN_ID, 'Редактор', ['board:update'])).rejects.toThrow(
      PermissionDependencyError,
    );

    expect(kit.store.roles.size).toBe(0);
  });

  it('refuses a name that differs from an existing one in case and spacing only', async () => {
    const { kit, create } = setup();
    kit.addRole(['board:view'], 'аналитик');

    await expect(create(ADMIN_ID, '  Аналитик ', ['board:view'])).rejects.toThrow(
      RoleNameTakenError,
    );
  });

  it('allows the same name in another organization', async () => {
    const { kit, create } = setup();
    kit.store.addOrganization('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    kit.store.addRole('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', {
      id: TEST_ROLE_ID,
      name: 'Аналитик',
      nameNormalized: 'аналитик',
      permissions: [],
      createdAt: new Date(),
    });

    await expect(create(ADMIN_ID, 'Аналитик', ['board:view'])).resolves.toMatchObject({
      name: 'Аналитик',
    });
  });

  it('refuses permissions the actor does not hold', async () => {
    const { kit, create } = setup();
    const ownRole = kit.addRole(['board:view', 'users:view', 'users:create']);
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', ownRole);

    await expect(create(MEMBER_ID, 'Финансы', ['billing:view'])).rejects.toThrow(ForbiddenError);
    await expect(create(MEMBER_ID, 'Просмотр', ['board:view'])).resolves.toBeDefined();
  });
});

describe('UpdateRoleHandler', () => {
  it('renames and changes permissions, and tells every holder', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view', 'board:update']);
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', TEST_ROLE_ID);

    const role = await update(ADMIN_ID, TEST_ROLE_ID, {
      name: 'Читатель',
      permissions: ['board:view'],
    });

    expect(role).toMatchObject({ name: 'Читатель', permissions: ['board:view'], memberCount: 1 });
    expect(kit.eventBus.published).toEqual([
      new MemberAccessChanged(TEST_ORGANIZATION_ID, MEMBER_ID),
    ]);
  });

  it('publishes nothing when only the name changes: nobody can do anything different', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view']);
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', TEST_ROLE_ID);

    await update(ADMIN_ID, TEST_ROLE_ID, { name: 'Другое имя' });

    expect(kit.eventBus.published).toEqual([]);
  });

  it('keeps the name when only the permissions change', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view'], 'Аналитик');

    const role = await update(ADMIN_ID, TEST_ROLE_ID, { permissions: ['chat:view'] });

    expect(role.name).toBe('Аналитик');
  });

  it('lets a role keep its own name', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view'], 'аналитик');

    await expect(update(ADMIN_ID, TEST_ROLE_ID, { name: 'Аналитик' })).resolves.toBeDefined();
  });

  it('refuses the name of another role', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view'], 'аналитик');
    kit.addRole(['board:view'], 'тестировщик', TEST_ROLE_ID.replace(/1$/, '2'));

    await expect(update(ADMIN_ID, TEST_ROLE_ID, { name: 'Тестировщик' })).rejects.toThrow(
      RoleNameTakenError,
    );
  });

  it('refuses permissions without the view of their section', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view']);

    await expect(update(ADMIN_ID, TEST_ROLE_ID, { permissions: ['chat:delete'] })).rejects.toThrow(
      PermissionDependencyError,
    );
  });

  it('refuses an editor who holds less than the role they would change', async () => {
    const { kit, update } = setup();
    kit.addRole(['board:view', 'billing:view']);
    const ownRole = kit.addRole(
      ['board:view', 'users:view', 'users:update'],
      'Менеджер',
      TEST_ROLE_ID.replace(/1$/, '2'),
    );
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', ownRole);

    await expect(update(MEMBER_ID, TEST_ROLE_ID, { permissions: ['board:view'] })).rejects.toThrow(
      ForbiddenError,
    );
  });

  it('does not find a role that does not exist', async () => {
    const { update } = setup();

    await expect(update(ADMIN_ID, TEST_ROLE_ID, { name: 'X' })).rejects.toThrow(NotFoundError);
  });
});

describe('DeleteRoleHandler', () => {
  it('deletes a role nobody holds', async () => {
    const { kit, remove } = setup();
    kit.addRole(['board:view']);

    await remove(OWNER_ID, TEST_ROLE_ID);

    expect(kit.store.roles.size).toBe(0);
  });

  it('refuses a role that a member holds, and keeps it', async () => {
    const { kit, remove } = setup();
    kit.addRole(['board:view']);
    kit.store.addMember(TEST_ORGANIZATION_ID, MEMBER_ID, 'member', TEST_ROLE_ID);

    await expect(remove(OWNER_ID, TEST_ROLE_ID)).rejects.toThrow(RoleInUseError);

    expect(kit.store.roles.size).toBe(1);
  });

  it('refuses a role that a pending invitation names', async () => {
    const { kit, remove } = setup();
    kit.addRole(['board:view']);
    kit.store.invitations.set('i1', {
      id: 'i1',
      organizationId: TEST_ORGANIZATION_ID,
      email: 'new@example.com',
      role: 'member',
      customRoleId: TEST_ROLE_ID,
      tokenHash: 'h'.repeat(64),
      invitedById: OWNER_ID,
      createdAt: new Date(),
      expiresAt: new Date(),
    });

    await expect(remove(OWNER_ID, TEST_ROLE_ID)).rejects.toThrow(RoleInUseError);
  });

  it('does not find a role that does not exist', async () => {
    const { remove } = setup();

    await expect(remove(OWNER_ID, TEST_ROLE_ID)).rejects.toThrow(NotFoundError);
  });
});
