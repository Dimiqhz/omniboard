import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  apiErrorBodySchema,
  billingOverviewSchema,
  invoicePageSchema,
  planChangeResultSchema,
  planQuoteSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedLoneUser, seedMember, seedRole } from './support/access-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { createBoard } from './support/kanban-requests.js';
import { seedWorkspace, type TestWorkspace } from './support/workspace-fixtures.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const FREE_PLAN = { plan: 'free', seatCount: 5 } as const;
const INVITATION_TTL_MS = 7 * 24 * 3_600_000;

const billingPath = (organizationId: string, suffix = ''): string =>
  `/organizations/${organizationId}/billing${suffix}`;
const newEmail = (): string => `guest-${randomUUID()}@example.com`;

describe('billing (e2e)', () => {
  let api: ApiTestApp;

  beforeAll(async () => {
    api = await createApiTestApp();
  });

  afterAll(async () => {
    await api.app.close();
  });

  function freeWorkspace(): Promise<TestWorkspace> {
    return seedWorkspace(api, FREE_PLAN);
  }

  async function addBoards(workspace: TestWorkspace, count: number): Promise<void> {
    for (let index = 0; index < count; index += 1) {
      await createBoard(workspace.owner.http, workspace.projectId, `Доска ${String(index)}`);
    }
  }

  function countBoards(workspace: TestWorkspace): Promise<number> {
    return api.prisma.board.count({
      where: { archivedAt: null, project: { organizationId: workspace.organizationId } },
    });
  }

  function changePlan(workspace: TestWorkspace, body: object, who = workspace.owner) {
    return who.http.post(billingPath(workspace.organizationId, '/plan-change')).send(body);
  }

  describe('overview', () => {
    it('describes a new organization: Free, its limits, usage and the demo catalog', async () => {
      const workspace = await freeWorkspace();
      await addBoards(workspace, 2);

      const response = await workspace.owner.http.get(billingPath(workspace.organizationId));

      expect(response.status).toBe(HTTP_OK);
      const overview = billingOverviewSchema.parse(response.body);
      expect(overview).toMatchObject({
        isDemo: true,
        plan: 'free',
        seats: 5,
        usage: { members: 1, pendingInvitations: 0, boards: 2 },
        limits: { boards: 3, seats: 5 },
      });
      expect(overview.catalog.map((offer) => offer.plan)).toEqual(['free', 'team', 'business']);
    });

    it('starts organizations on Free with five seats when nothing says otherwise', async () => {
      const organization = await api.prisma.organization.create({
        data: { name: 'Без тарифа', slug: `e2e-${randomUUID()}` },
      });

      expect(organization).toMatchObject({ plan: 'free', seatCount: 5 });
    });

    it('does not count an archived board', async () => {
      const workspace = await freeWorkspace();
      const board = await createBoard(workspace.owner.http, workspace.projectId);
      await workspace.owner.http.delete(`/boards/${board.id}`).expect(204);

      const response = await workspace.owner.http.get(billingPath(workspace.organizationId));

      expect(billingOverviewSchema.parse(response.body).usage.boards).toBe(0);
    });
  });

  describe('board limit (A6)', () => {
    it('answers 409 PLAN_LIMIT_EXCEEDED beyond the limit of Free, then 201 after the change to Team', async () => {
      const workspace = await freeWorkspace();
      await addBoards(workspace, 3);
      const path = `/projects/${workspace.projectId}/boards`;

      const refused = await workspace.owner.http.post(path).send({ name: 'Четвёртая' });

      expect(refused.status).toBe(HTTP_CONFLICT);
      const body = apiErrorBodySchema.parse(refused.body);
      expect(body.error).toEqual({
        code: 'PLAN_LIMIT_EXCEEDED',
        message: 'Тариф Free: не больше 3 досок. Смените тариф в разделе «Биллинг».',
        details: { resource: 'boards', limit: 3, plan: 'free' },
      });
      expect(await countBoards(workspace)).toBe(3);

      await changePlan(workspace, { plan: 'team', seats: 5 }).expect(HTTP_CREATED);
      const allowed = await workspace.owner.http.post(path).send({ name: 'Четвёртая' });

      expect(allowed.status).toBe(HTTP_CREATED);
    });

    it('lets a new board in after one is archived', async () => {
      const workspace = await freeWorkspace();
      await addBoards(workspace, 3);
      const first = await api.prisma.board.findFirstOrThrow({
        where: { project: { organizationId: workspace.organizationId } },
      });
      await workspace.owner.http.delete(`/boards/${first.id}`).expect(204);

      await expect(createBoard(workspace.owner.http, workspace.projectId)).resolves.toBeDefined();
    });

    it('does not count the boards of another organization', async () => {
      const mine = await freeWorkspace();
      const other = await freeWorkspace();
      await addBoards(other, 3);

      await expect(createBoard(mine.owner.http, mine.projectId)).resolves.toBeDefined();
    });
  });

  describe('races on the limit (C8)', () => {
    it('lets exactly one of two parallel board creations at the limit through', async () => {
      const workspace = await freeWorkspace();
      await addBoards(workspace, 2);
      const path = `/projects/${workspace.projectId}/boards`;

      const responses = await Promise.all(
        [1, 2].map((index) =>
          workspace.owner.http.post(path).send({ name: `Гонка ${String(index)}` }),
        ),
      );

      expect(responses.map((response) => response.status).sort()).toEqual([
        HTTP_CREATED,
        HTTP_CONFLICT,
      ]);
      expect(await countBoards(workspace)).toBe(3);
    });

    it('lets exactly one of eight parallel creations through with one board of room', async () => {
      const workspace = await freeWorkspace();
      await addBoards(workspace, 2);
      const path = `/projects/${workspace.projectId}/boards`;

      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          workspace.owner.http.post(path).send({ name: `Гонка ${String(index)}` }),
        ),
      );

      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === HTTP_CREATED)).toHaveLength(1);
      expect(statuses.filter((status) => status === HTTP_CONFLICT)).toHaveLength(7);
      expect(await countBoards(workspace)).toBe(3);
    });

    it('lets exactly one of several parallel invitations take the one free seat', async () => {
      const workspace = await freeWorkspace();
      for (let index = 0; index < 3; index += 1) await workspace.addMember('member');
      const path = `/organizations/${workspace.organizationId}/invitations`;

      const responses = await Promise.all(
        Array.from({ length: 6 }, () =>
          workspace.owner.http.post(path).send({ email: newEmail(), role: 'member' }),
        ),
      );

      const statuses = responses.map((response) => response.status);
      expect(statuses.filter((status) => status === HTTP_CREATED)).toHaveLength(1);
      expect(statuses.filter((status) => status === HTTP_CONFLICT)).toHaveLength(5);
      expect(
        await api.prisma.invitation.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(1);
    });

    it('serializes parallel plan changes: every one lands and the invoices are numbered one by one', async () => {
      const workspace = await freeWorkspace();

      const responses = await Promise.all(
        [2, 3, 4, 5, 6].map((seats) => changePlan(workspace, { plan: 'team', seats })),
      );

      expect(responses.map((response) => response.status)).toEqual(Array(5).fill(HTTP_CREATED));
      const invoices = await api.prisma.invoice.findMany({
        where: { organizationId: workspace.organizationId },
        select: { number: true },
        orderBy: { number: 'asc' },
      });
      expect(invoices.map((invoice) => invoice.number)).toEqual([
        'DEMO-000001',
        'DEMO-000002',
        'DEMO-000003',
        'DEMO-000004',
        'DEMO-000005',
      ]);
    });
  });

  describe('seat limit (A7)', () => {
    it('refuses an invitation beyond the seats, counting members and pending invitations', async () => {
      const workspace = await freeWorkspace();
      for (let index = 0; index < 3; index += 1) await workspace.addMember('viewer');
      const path = `/organizations/${workspace.organizationId}/invitations`;
      await workspace.owner.http
        .post(path)
        .send({ email: newEmail(), role: 'member' })
        .expect(HTTP_CREATED);

      const refused = await workspace.owner.http
        .post(path)
        .send({ email: newEmail(), role: 'member' });

      expect(refused.status).toBe(HTTP_CONFLICT);
      expect(apiErrorBodySchema.parse(refused.body).error).toMatchObject({
        code: 'PLAN_LIMIT_EXCEEDED',
        details: { resource: 'seats', limit: 5, plan: 'free' },
      });
    });

    it('lets the same email be invited again with the seats full', async () => {
      const workspace = await freeWorkspace();
      for (let index = 0; index < 3; index += 1) await workspace.addMember('viewer');
      const path = `/organizations/${workspace.organizationId}/invitations`;
      const email = newEmail();
      await workspace.owner.http.post(path).send({ email, role: 'member' }).expect(HTTP_CREATED);

      const again = await workspace.owner.http.post(path).send({ email, role: 'viewer' });

      expect(again.status).toBe(HTTP_CREATED);
    });

    it('lets more invitations in after the seats are raised', async () => {
      const workspace = await freeWorkspace();
      for (let index = 0; index < 4; index += 1) await workspace.addMember('viewer');
      const path = `/organizations/${workspace.organizationId}/invitations`;
      await workspace.owner.http
        .post(path)
        .send({ email: newEmail(), role: 'member' })
        .expect(HTTP_CONFLICT);

      await changePlan(workspace, { plan: 'team', seats: 6 }).expect(HTTP_CREATED);

      await workspace.owner.http
        .post(path)
        .send({ email: newEmail(), role: 'member' })
        .expect(HTTP_CREATED);
    });

    it('accepts an invitation that holds the last seat', async () => {
      const workspace = await freeWorkspace();
      for (let index = 0; index < 3; index += 1) await workspace.addMember('viewer');
      const email = newEmail();
      const created = await workspace.owner.http
        .post(`/organizations/${workspace.organizationId}/invitations`)
        .send({ email, role: 'member' });
      const guest = await seedLoneUser(api, email);

      const accepted = await guest.http
        .post('/invitations/accept')
        .send({ token: (created.body as { token: string }).token });

      expect(accepted.status).toBe(HTTP_OK);
      expect(
        await api.prisma.membership.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(5);
    });

    it('refuses to accept beyond the seats and leaves the invitation usable', async () => {
      const workspace = await freeWorkspace();
      const email = newEmail();
      const guest = await seedLoneUser(api, email);
      const token = randomBytes(32).toString('base64url');
      for (let index = 0; index < 5; index += 1) await workspace.addMember('viewer');
      await api.prisma.invitation.create({
        data: {
          organizationId: workspace.organizationId,
          email,
          role: 'member',
          tokenHash: createHash('sha256').update(token).digest('hex'),
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        },
      });

      const refused = await guest.http.post('/invitations/accept').send({ token });

      expect(refused.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(refused.body)).toBe('PLAN_LIMIT_EXCEEDED');
      expect(
        await api.prisma.membership.count({
          where: { organizationId: workspace.organizationId, userId: guest.userId },
        }),
      ).toBe(0);
      expect(
        await api.prisma.invitation.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(1);
    });
  });

  describe('quote and plan change', () => {
    it('quotes the change and charges the same on making it, with an invoice in the history', async () => {
      const workspace = await freeWorkspace();
      const path = billingPath(workspace.organizationId);

      const quoteResponse = await workspace.owner.http.get(`${path}/quote?plan=team&seats=10`);
      expect(quoteResponse.status).toBe(HTTP_OK);
      const quote = planQuoteSchema.parse(quoteResponse.body);
      const changeResponse = await changePlan(workspace, { plan: 'team', seats: 10 });

      expect(changeResponse.status).toBe(HTTP_CREATED);
      const { billing, invoice } = planChangeResultSchema.parse(changeResponse.body);
      expect(billing).toMatchObject({ plan: 'team', seats: 10, limits: { boards: 20, seats: 10 } });
      expect(invoice).toMatchObject({
        number: 'DEMO-000001',
        plan: 'team',
        seats: 10,
        status: 'paid_demo',
      });
      expect(invoice.periodStart).toBe(quote.periodStart);
      expect(Math.abs(invoice.amountKopecks - quote.amountKopecks)).toBeLessThan(10 * 69_000);
      expect(quote.creditKopecks).toBe(0);
      expect(quote.newPlanCostKopecks).toBe(quote.amountKopecks);
    });

    it('does not write anything when it only quotes', async () => {
      const workspace = await freeWorkspace();

      await workspace.owner.http
        .get(`${billingPath(workspace.organizationId)}/quote?plan=business&seats=3`)
        .expect(HTTP_OK);

      expect(
        await api.prisma.invoice.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(0);
      expect(
        (
          await api.prisma.organization.findUniqueOrThrow({
            where: { id: workspace.organizationId },
          })
        ).plan,
      ).toBe('free');
    });

    it('lists the invoices page by page, the newest first', async () => {
      const workspace = await freeWorkspace();
      await changePlan(workspace, { plan: 'team', seats: 5 }).expect(HTTP_CREATED);
      await changePlan(workspace, { plan: 'team', seats: 6 }).expect(HTTP_CREATED);
      await changePlan(workspace, { plan: 'business', seats: 6 }).expect(HTTP_CREATED);
      const path = billingPath(workspace.organizationId, '/invoices');

      const first = await workspace.owner.http.get(`${path}?limit=2`);
      const second = await workspace.owner.http.get(`${path}?limit=2&page=2`);

      const firstPage = invoicePageSchema.parse(first.body);
      const secondPage = invoicePageSchema.parse(second.body);
      expect(firstPage.total).toBe(3);
      expect(firstPage.items.map((invoice) => invoice.number)).toEqual([
        'DEMO-000003',
        'DEMO-000002',
      ]);
      expect(secondPage.items.map((invoice) => invoice.number)).toEqual(['DEMO-000001']);
    });

    it('blocks a downgrade below the boards in use and names what to remove', async () => {
      const workspace = await freeWorkspace();
      await changePlan(workspace, { plan: 'team', seats: 5 }).expect(HTTP_CREATED);
      await addBoards(workspace, 5);

      const refused = await changePlan(workspace, { plan: 'free', seats: 5 });

      expect(refused.status).toBe(HTTP_CONFLICT);
      expect(apiErrorBodySchema.parse(refused.body).error).toMatchObject({
        code: 'PLAN_DOWNGRADE_BLOCKED',
        details: { plan: 'free', violations: [{ resource: 'boards', limit: 3, used: 5 }] },
      });
      expect(
        (
          await api.prisma.organization.findUniqueOrThrow({
            where: { id: workspace.organizationId },
          })
        ).plan,
      ).toBe('team');
      expect(
        await api.prisma.invoice.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(1);
    });

    it('blocks seats below members plus pending invitations', async () => {
      const workspace = await freeWorkspace();
      await changePlan(workspace, { plan: 'team', seats: 8 }).expect(HTTP_CREATED);
      for (let index = 0; index < 3; index += 1) await workspace.addMember('viewer');
      await workspace.owner.http
        .post(`/organizations/${workspace.organizationId}/invitations`)
        .send({ email: newEmail(), role: 'member' })
        .expect(HTTP_CREATED);

      const refused = await changePlan(workspace, { plan: 'team', seats: 4 });

      expect(refused.status).toBe(HTTP_CONFLICT);
      expect(apiErrorBodySchema.parse(refused.body).error).toMatchObject({
        code: 'PLAN_DOWNGRADE_BLOCKED',
        details: { violations: [{ resource: 'seats', limit: 4, used: 5 }] },
      });
    });

    it('answers 422 for a change that changes nothing and for seats beyond the plan', async () => {
      const workspace = await freeWorkspace();
      await changePlan(workspace, { plan: 'team', seats: 5 }).expect(HTTP_CREATED);

      const same = await changePlan(workspace, { plan: 'team', seats: 5 });
      const tooMany = await changePlan(workspace, { plan: 'team', seats: 51 });

      expect(same.status).toBe(HTTP_UNPROCESSABLE);
      expect(tooMany.status).toBe(HTTP_UNPROCESSABLE);
      expect(errorCodeOf(same.body)).toBe('VALIDATION_FAILED');
    });

    it.each([
      ['unknown plan', { plan: 'enterprise', seats: 5 }],
      ['no seats', { plan: 'team' }],
      ['zero seats', { plan: 'team', seats: 0 }],
      ['fractional seats', { plan: 'team', seats: 2.5 }],
      ['seats as text', { plan: 'team', seats: '5' }],
      ['card data', { plan: 'team', seats: 5, cardNumber: '4242424242424242', cvc: '123' }],
    ])('answers 400 VALIDATION_FAILED for %s', async (_label, body) => {
      const workspace = await freeWorkspace();

      const response = await changePlan(workspace, body);

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(response.body)).not.toContain('4242');
    });

    it.each([
      'plan=team',
      'seats=3',
      'plan=team&seats=abc',
      'plan=gold&seats=3',
      'plan=team&seats=3&x=1',
    ])('answers 400 for the quote query %s', async (query) => {
      const workspace = await freeWorkspace();

      const response = await workspace.owner.http.get(
        `${billingPath(workspace.organizationId)}/quote?${query}`,
      );

      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });

    it.each(['limit=1000', 'limit=0', 'page=0', 'page=abc'])(
      'answers 400 for the invoice list query %s',
      async (query) => {
        const workspace = await freeWorkspace();

        const response = await workspace.owner.http.get(
          `${billingPath(workspace.organizationId, '/invoices')}?${query}`,
        );

        expect(response.status).toBe(HTTP_BAD_REQUEST);
      },
    );
  });

  describe('access (C1, C10)', () => {
    it('refuses the plan change to a member without billing:update and changes nothing (C10)', async () => {
      const workspace = await freeWorkspace();
      const member = await workspace.addMember('member');

      const response = await changePlan(workspace, { plan: 'team', seats: 5 }, member);

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      expect(
        (
          await api.prisma.organization.findUniqueOrThrow({
            where: { id: workspace.organizationId },
          })
        ).plan,
      ).toBe('free');
      expect(
        await api.prisma.invoice.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(0);
    });

    it('refuses even reading to a member without billing:view', async () => {
      const workspace = await freeWorkspace();
      const member = await workspace.addMember('member');

      const response = await member.http.get(billingPath(workspace.organizationId));

      expect(response.status).toBe(HTTP_FORBIDDEN);
    });

    it('lets a custom role with billing:view read but not change', async () => {
      const workspace = await freeWorkspace();
      const roleId = await seedRole(
        api,
        workspace.organizationId,
        `Бухгалтер ${randomUUID().slice(0, 8)}`,
        ['billing:view'],
      );
      const accountant = await seedMember(api, workspace, { role: 'viewer', customRoleId: roleId });

      const read = await accountant.http.get(billingPath(workspace.organizationId, '/invoices'));
      const change = await changePlan(workspace, { plan: 'team', seats: 5 }, accountant);

      expect(read.status).toBe(HTTP_OK);
      expect(change.status).toBe(HTTP_FORBIDDEN);
    });

    it('refuses an owner of another organization on every route, without a word of the data (C1)', async () => {
      const mine = await freeWorkspace();
      const foreign = await freeWorkspace();

      const attempts = [
        foreign.owner.http.get(billingPath(mine.organizationId)),
        foreign.owner.http.get(`${billingPath(mine.organizationId)}/quote?plan=team&seats=3`),
        foreign.owner.http.get(billingPath(mine.organizationId, '/invoices')),
        changePlan(mine, { plan: 'team', seats: 5 }, foreign.owner),
      ];
      const responses = await Promise.all(attempts);

      for (const response of responses) {
        expect(response.status).toBe(HTTP_FORBIDDEN);
        expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
        expect(JSON.stringify(response.body)).not.toContain(mine.organizationId);
      }
      expect(
        await api.prisma.invoice.count({ where: { organizationId: mine.organizationId } }),
      ).toBe(0);
    });

    it('answers 401 without a token', async () => {
      const workspace = await freeWorkspace();

      const response = await request(api.server).get(billingPath(workspace.organizationId));

      expect(response.status).toBe(HTTP_UNAUTHORIZED);
    });

    it('answers 403 for an organization that does not exist, like for one that is not yours', async () => {
      const workspace = await freeWorkspace();

      const response = await workspace.owner.http.get(billingPath(randomUUID()));

      expect(response.status).toBe(HTTP_FORBIDDEN);
    });
  });

  describe('no payment data (C9)', () => {
    it('has no route that takes a payment method', async () => {
      const docs = await createApiTestApp({ docsEnabled: true });
      try {
        const response = await request(docs.server).get('/docs-json');

        expect(response.status).toBe(HTTP_OK);
        const paths = Object.keys((response.body as { paths: Record<string, unknown> }).paths);
        expect(paths.filter((path) => /payment|checkout/i.test(path))).toEqual([]);
        expect(JSON.stringify(response.body)).not.toMatch(/cvc|cvv|card_?number/i);
        expect(paths.filter((path) => path.includes('/billing'))).toEqual([
          '/organizations/{organizationId}/billing',
          '/organizations/{organizationId}/billing/quote',
          '/organizations/{organizationId}/billing/plan-change',
          '/organizations/{organizationId}/billing/invoices',
        ]);
      } finally {
        await docs.app.close();
      }
    });

    it.each(['payment-method', 'payment', 'card'])(
      'answers 404 on POST billing/%s',
      async (name) => {
        const workspace = await freeWorkspace();

        const response = await workspace.owner.http
          .post(billingPath(workspace.organizationId, `/${name}`))
          .send({ number: '4242424242424242' });

        expect(response.status).toBe(404);
      },
    );
  });
});
