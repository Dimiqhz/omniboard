import type { PrismaClient } from '../prisma/generated/client.js';
import type {
  DemoCanvasPlan,
  DemoOrganizationPlan,
  DemoProjectPlan,
} from './build-demo-organization.js';
import {
  removeOrganizationProjects,
  writeBoardHistory,
  type DemoTransaction,
} from './demo-history-writer.js';

const WRITE_TIMEOUT_MS = 120_000;

export interface DemoOrganizationWriteResult {
  readonly organizationId: string;
  readonly members: number;
  readonly projects: number;
  readonly cards: number;
  readonly cardEvents: number;
  readonly channels: number;
  readonly messages: number;
  readonly canvases: number;
  readonly invoices: number;
}

/** A planned demo person has no user row. */
export class DemoUserMissingError extends Error {
  constructor() {
    super('A demo person has no user row.');
    this.name = 'DemoUserMissingError';
  }
}

type UserIdsByEmail = ReadonlyMap<string, string>;

function userIdOf(userIds: UserIdsByEmail, email: string): string {
  const id = userIds.get(email);
  if (id === undefined) throw new DemoUserMissingError();
  return id;
}

async function clearOrganization(tx: DemoTransaction, organizationId: string): Promise<void> {
  await tx.chatChannel.deleteMany({ where: { organizationId } });
  await removeOrganizationProjects(tx, organizationId);
  await tx.membership.deleteMany({ where: { organizationId } });
  await tx.invitation.deleteMany({ where: { organizationId } });
  await tx.organizationRole.deleteMany({ where: { organizationId } });
  await tx.invoice.deleteMany({ where: { organizationId } });
}

async function upsertUsers(
  tx: DemoTransaction,
  plan: DemoOrganizationPlan,
  passwordHashes: ReadonlyMap<string, string>,
): Promise<UserIdsByEmail> {
  const userIds = new Map<string, string>();
  for (const member of plan.members) {
    const passwordHash = passwordHashes.get(member.email) ?? null;
    const user = await tx.user.upsert({
      where: { email: member.email },
      update: { displayName: member.displayName, passwordHash },
      create: { email: member.email, displayName: member.displayName, passwordHash },
      select: { id: true },
    });
    userIds.set(member.email, user.id);
  }
  return userIds;
}

async function writeMembers(
  tx: DemoTransaction,
  organizationId: string,
  plan: DemoOrganizationPlan,
  userIds: UserIdsByEmail,
): Promise<void> {
  const customRole = await tx.organizationRole.create({
    data: { organizationId, ...plan.customRole, permissions: [...plan.customRole.permissions] },
    select: { id: true },
  });
  await tx.membership.createMany({
    data: plan.members.map((member) => ({
      organizationId,
      userId: userIdOf(userIds, member.email),
      role: member.role,
      customRoleId: member.holdsCustomRole ? customRole.id : null,
    })),
  });
}

async function writeChannel(
  tx: DemoTransaction,
  organizationId: string,
  projectId: string,
  project: DemoProjectPlan,
  userIds: UserIdsByEmail,
): Promise<void> {
  const { messages } = project.channel;
  const channel = await tx.chatChannel.create({
    data: {
      organizationId,
      projectId,
      kind: 'project',
      name: project.channel.name,
      lastSeq: messages.length,
    },
    select: { id: true },
  });
  await tx.chatMessage.createMany({
    data: messages.map((message, index) => ({
      id: message.id,
      channelId: channel.id,
      seq: index + 1,
      authorId: userIdOf(userIds, message.authorEmail),
      clientMessageId: message.clientMessageId,
      body: message.body,
      createdAt: message.createdAt,
    })),
  });
}

async function writeCanvas(
  tx: DemoTransaction,
  projectId: string,
  canvas: DemoCanvasPlan,
  userIds: UserIdsByEmail,
): Promise<void> {
  const created = await tx.canvas.create({
    data: {
      projectId,
      name: canvas.name,
      revision: canvas.revision,
      document: canvas.document,
      createdAt: canvas.version.createdAt,
      updatedAt: canvas.version.createdAt,
    },
    select: { id: true },
  });
  await tx.canvasVersion.create({
    data: {
      canvasId: created.id,
      number: canvas.version.number,
      label: canvas.version.label,
      revision: canvas.revision,
      document: canvas.document,
      automatic: false,
      createdBy: userIdOf(userIds, canvas.version.authorEmail),
      createdAt: canvas.version.createdAt,
    },
  });
}

async function writeProject(
  tx: DemoTransaction,
  organizationId: string,
  project: DemoProjectPlan,
  userIds: UserIdsByEmail,
): Promise<void> {
  const actorIds = new Map(
    project.history.actors.map((actor) => [actor.id, userIdOf(userIds, actor.email)]),
  );
  const { projectId } = await writeBoardHistory(
    tx,
    organizationId,
    project,
    project.history,
    actorIds,
  );
  await tx.ciConnection.create({ data: { projectId, ...project.ci } });
  await writeChannel(tx, organizationId, projectId, project, userIds);
  if (project.canvas !== null) await writeCanvas(tx, projectId, project.canvas, userIds);
}

/**
 * Replaces the demo organization's contents with `plan` in one transaction under a row lock;
 * nothing outside the demo organization and its users changes.
 */
export async function writeDemoOrganization(
  client: PrismaClient,
  plan: DemoOrganizationPlan,
  passwordHashes: ReadonlyMap<string, string>,
): Promise<DemoOrganizationWriteResult> {
  return client.$transaction(
    async (tx) => {
      const { slug, ...profile } = plan.organization;
      const organization = await tx.organization.upsert({
        where: { slug },
        update: profile,
        create: { slug, ...profile },
        select: { id: true },
      });
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organization.id}::uuid FOR UPDATE`;
      await clearOrganization(tx, organization.id);
      const userIds = await upsertUsers(tx, plan, passwordHashes);
      await writeMembers(tx, organization.id, plan, userIds);
      for (const project of plan.projects) {
        await writeProject(tx, organization.id, project, userIds);
      }
      await tx.invoice.createMany({
        data: plan.invoices.map((invoice) => ({
          ...invoice,
          organizationId: organization.id,
          plan: plan.organization.plan,
          status: 'paid_demo' as const,
        })),
      });
      return {
        organizationId: organization.id,
        members: plan.members.length,
        projects: plan.projects.length,
        cards: plan.projects.reduce((total, project) => total + project.history.cards.length, 0),
        cardEvents: plan.projects.reduce(
          (total, project) => total + project.history.events.length,
          0,
        ),
        channels: plan.projects.length,
        messages: plan.projects.reduce(
          (total, project) => total + project.channel.messages.length,
          0,
        ),
        canvases: plan.projects.filter((project) => project.canvas !== null).length,
        invoices: plan.invoices.length,
      };
    },
    { timeout: WRITE_TIMEOUT_MS, maxWait: WRITE_TIMEOUT_MS },
  );
}
