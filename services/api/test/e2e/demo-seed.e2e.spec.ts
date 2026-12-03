import {
  canvasDocumentSchema,
  MEMBERSHIP_ROLES,
  pipelinesResponseSchema,
  sessionResponseSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEMO_ORGANIZATION_PROFILE,
  DEMO_PEOPLE,
  demoEmailOf,
} from '../../src/infrastructure/demo/demo-vocabulary.js';
import { main } from '../../src/infrastructure/demo/seed-demo.js';
import type { PrismaClient } from '../../src/infrastructure/prisma/generated/client.js';
import {
  CLIENT_ORIGIN,
  postLoginForm,
  postRefresh,
  postRegisterForm,
  refreshCookieHeader,
  registerFields,
} from './support/auth-requests.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { DEMO_SEED_TEST_PASSWORD, demoSeedEnv } from './support/demo-seed-env.js';

const SEED_MOMENT = new Date('2026-12-03T10:15:00.000Z');
const SECOND_RUN_MOMENT = new Date('2026-12-03T10:16:00.000Z');
const MIN_PROJECTS = 3;
const MIN_CHANNELS = 3;
const demoEmails = DEMO_PEOPLE.map((person) => demoEmailOf(person));

async function demoOrganizationId(prisma: PrismaClient): Promise<string> {
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { slug: DEMO_ORGANIZATION_PROFILE.slug },
    select: { id: true },
  });
  return organization.id;
}

async function countDemoRows(prisma: PrismaClient): Promise<Record<string, number>> {
  const organizationId = await demoOrganizationId(prisma);
  const inOrganization = { organizationId };
  const inProject = { project: { organizationId } };
  const inBoard = { board: { project: { organizationId } } };
  return {
    organizations: await prisma.organization.count({
      where: { slug: DEMO_ORGANIZATION_PROFILE.slug },
    }),
    memberships: await prisma.membership.count({ where: inOrganization }),
    roles: await prisma.organizationRole.count({ where: inOrganization }),
    invoices: await prisma.invoice.count({ where: inOrganization }),
    projects: await prisma.project.count({ where: inOrganization }),
    boards: await prisma.board.count({ where: inProject }),
    columns: await prisma.column.count({ where: inBoard }),
    cards: await prisma.card.count({ where: inBoard }),
    cardEvents: await prisma.cardEvent.count({ where: { card: inBoard } }),
    channels: await prisma.chatChannel.count({ where: inOrganization }),
    messages: await prisma.chatMessage.count({ where: { channel: inOrganization } }),
    canvases: await prisma.canvas.count({ where: inProject }),
    canvasVersions: await prisma.canvasVersion.count({ where: { canvas: inProject } }),
    ciConnections: await prisma.ciConnection.count({ where: inProject }),
    users: await prisma.user.count({ where: { email: { in: demoEmails } } }),
  };
}

async function bystanderState(prisma: PrismaClient, email: string): Promise<unknown> {
  return prisma.user.findUniqueOrThrow({
    where: { email },
    include: { memberships: { include: { organization: { include: { projects: true } } } } },
  });
}

describe('demo seed (e2e)', () => {
  let api: ApiTestApp;
  let bystanderEmail: string;
  let bystanderBefore: unknown;
  let countsAfterFirstRun: Record<string, number>;
  let countsAfterSecondRun: Record<string, number>;

  beforeAll(async () => {
    api = await createApiTestApp();
    const fields = registerFields();
    await postRegisterForm(api.server, fields);
    bystanderEmail = fields.email;
    bystanderBefore = await bystanderState(api.prisma, bystanderEmail);

    await main(demoSeedEnv(), SEED_MOMENT);
    countsAfterFirstRun = await countDemoRows(api.prisma);
    await main(demoSeedEnv(), SECOND_RUN_MOMENT);
    countsAfterSecondRun = await countDemoRows(api.prisma);
  }, 120_000);

  afterAll(async () => {
    await api.app.close();
  });

  describe('A1: a rerun', () => {
    it('gives the same row counts of the demo organization, with no duplicates', () => {
      expect(countsAfterSecondRun).toEqual(countsAfterFirstRun);
      expect(countsAfterSecondRun['organizations']).toBe(1);
      expect(countsAfterSecondRun['users']).toBe(demoEmails.length);
    });
  });

  describe('A2: what the demo organization holds', () => {
    it('has a paid plan with invoices and members of every role', async () => {
      const organization = await api.prisma.organization.findUniqueOrThrow({
        where: { slug: DEMO_ORGANIZATION_PROFILE.slug },
        include: { memberships: true, invoices: true },
      });

      expect(organization.plan).not.toBe('free');
      expect(organization.invoices.length).toBeGreaterThan(0);
      expect(organization.memberships).toHaveLength(8);
      expect(new Set(organization.memberships.map((membership) => membership.role))).toEqual(
        new Set(MEMBERSHIP_ROLES),
      );
      expect(
        organization.memberships.filter((membership) => membership.customRoleId !== null),
      ).toHaveLength(1);
    });

    it('has three projects, each with a board of columns, numbered cards and past events', async () => {
      const organizationId = await demoOrganizationId(api.prisma);
      const projects = await api.prisma.project.findMany({
        where: { organizationId },
        include: { boards: { include: { columns: true, cards: true } } },
      });

      expect(projects.length).toBeGreaterThanOrEqual(MIN_PROJECTS);
      for (const project of projects) {
        const [board] = project.boards;
        expect(board?.columns.length).toBeGreaterThan(1);
        expect(board?.cards.length).toBeGreaterThan(0);
        expect(board?.cards.every((card) => card.number >= 1)).toBe(true);
        expect(project.cardCounter).toBe(board?.cards.length);
        const events = await api.prisma.cardEvent.aggregate({
          where: { boardId: board?.id ?? '' },
          _count: true,
          _max: { occurredAt: true },
        });
        expect(events._count).toBeGreaterThan(0);
        expect(events._max.occurredAt?.getTime()).toBeLessThan(SEED_MOMENT.getTime());
      }
    });

    it('has a canvas with nodes and connections', async () => {
      const organizationId = await demoOrganizationId(api.prisma);

      const canvas = await api.prisma.canvas.findFirstOrThrow({
        where: { project: { organizationId } },
        include: { versions: true },
      });

      const document = canvasDocumentSchema.parse(canvas.document);
      expect(document.nodes.length).toBeGreaterThan(1);
      expect(document.edges.length).toBeGreaterThan(0);
      expect(canvas.versions.length).toBeGreaterThan(0);
    });

    it('has at least three chat channels with messages from different members', async () => {
      const organizationId = await demoOrganizationId(api.prisma);
      const channels = await api.prisma.chatChannel.findMany({
        where: { organizationId },
        include: { messages: { orderBy: { seq: 'asc' } } },
      });

      expect(channels.length).toBeGreaterThanOrEqual(MIN_CHANNELS);
      for (const channel of channels) {
        expect(new Set(channel.messages.map((message) => message.authorId)).size).toBeGreaterThan(
          1,
        );
        expect(channel.messages.map((message) => Number(message.seq))).toEqual(
          channel.messages.map((_, index) => index + 1),
        );
        expect(Number(channel.lastSeq)).toBe(channel.messages.length);
      }
    });

    it('lists pipelines of a project from the demo provider, with no token', async () => {
      const [owner] = demoEmails;
      const login = await postLoginForm(api.server, {
        email: owner ?? '',
        password: DEMO_SEED_TEST_PASSWORD,
      });
      const session = await postRefresh(api.server, refreshCookieHeader(login));
      const { accessToken } = sessionResponseSchema.parse(session.body);
      const organizationId = await demoOrganizationId(api.prisma);
      const project = await api.prisma.project.findFirstOrThrow({ where: { organizationId } });

      const response = await request(api.server)
        .get(`/projects/${project.id}/pipelines`)
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      const pipelines = pipelinesResponseSchema.parse(response.body);
      expect(pipelines.source).toBe('demo');
      expect(pipelines.runs.length).toBeGreaterThan(0);
    });
  });

  describe('A3: signing in', () => {
    it('signs every demo account in with the demo password and stores an argon2id hash', async () => {
      expect(demoEmails).toHaveLength(8);

      for (const email of demoEmails) {
        const response = await postLoginForm(api.server, {
          email,
          password: DEMO_SEED_TEST_PASSWORD,
        });

        expect(response.status, `login status of ${email}`).toBe(303);
        expect(response.headers['location'], `redirect of ${email}`).toBe(`${CLIENT_ORIGIN}/`);
        const user = await api.prisma.user.findUniqueOrThrow({ where: { email } });
        expect(user.passwordHash, `hash of ${email}`).toMatch(/^\$argon2id\$/);
        expect(user.passwordHash, `hash of ${email}`).not.toContain(DEMO_SEED_TEST_PASSWORD);
      }
    });
  });

  describe('A4: a refused run writes nothing', () => {
    const refusals: readonly [string, NodeJS.ProcessEnv][] = [
      ['NODE_ENV=production', demoSeedEnv({ NODE_ENV: 'production' })],
      ['no DATABASE_URL', demoSeedEnv({ DATABASE_URL: undefined })],
      ['no DEMO_USER_PASSWORD', demoSeedEnv({ DEMO_USER_PASSWORD: undefined })],
      ['a password the policy rejects', demoSeedEnv({ DEMO_USER_PASSWORD: 'too-short' })],
    ];

    it.each(refusals)('refuses with %s and leaves the rows as they were', async (_name, env) => {
      const failure = main(env, SEED_MOMENT);

      await expect(failure).rejects.toBeInstanceOf(Error);
      await expect(failure).rejects.not.toThrow(DEMO_SEED_TEST_PASSWORD);
      await expect(failure).rejects.not.toThrow(String(process.env['DATABASE_URL']));
      expect(await countDemoRows(api.prisma)).toEqual(countsAfterSecondRun);
    });

    it('names the key and not its value', async () => {
      await expect(
        main(demoSeedEnv({ DEMO_USER_PASSWORD: undefined }), SEED_MOMENT),
      ).rejects.toThrow('DEMO_USER_PASSWORD');
      await expect(main(demoSeedEnv({ DATABASE_URL: 'not-a-url' }), SEED_MOMENT)).rejects.toThrow(
        'DATABASE_URL',
      );
    });
  });

  describe('A6: data outside the demo organization', () => {
    it('is the same after two runs', async () => {
      expect(await bystanderState(api.prisma, bystanderEmail)).toEqual(bystanderBefore);
    });
  });
});
