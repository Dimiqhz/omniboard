import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  CARD_TITLE_MAX_LENGTH,
  apiErrorBodySchema,
  boardViewSchema,
  cardSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorCodeOf } from './support/error-code.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import { invitationsPath, membersPath, rolesPath, seedRole } from './support/access-fixtures.js';
import { seedWorkspace, type TestMember } from './support/workspace-fixtures.js';

const STACK_TRACE_MARKER = '    at ';
const INJECTION_TITLE = "x'); DROP TABLE cards; --";
const ECHO_MARKER = 'echo-marker-7f3a';

describe('API security regressions (e2e)', () => {
  let api: ApiTestApp;
  let projectId: string;
  let owner: TestMember;

  beforeAll(async () => {
    api = await createApiTestApp();
    ({ projectId, owner } = await seedWorkspace(api));
  });

  afterAll(async () => {
    await api.app.close();
  });

  describe('C1: SQL injection through user text', () => {
    it('stores and returns a hostile title verbatim and keeps the cards table', async () => {
      const board = await createBoard(owner.http, projectId);
      const column = await createColumn(owner.http, board.id);

      const created = await owner.http.post(`/boards/${board.id}/cards`).send({
        columnId: column.id,
        title: INJECTION_TITLE,
        description: "'; DELETE FROM cards;",
      });
      const card = cardSchema.parse(created.body);
      const read = await owner.http.get(`/boards/${board.id}/cards/${card.id}`);

      expect(created.status).toBe(201);
      expect(cardSchema.parse(read.body)).toMatchObject({
        title: INJECTION_TITLE,
        description: "'; DELETE FROM cards;",
      });
      expect(await api.prisma.card.count({ where: { id: card.id } })).toBe(1);
    });
  });

  describe('C2: invalid input never reaches the database', () => {
    interface InvalidRequest {
      readonly name: string;
      readonly send: (ids: { boardId: string; columnId: string; cardId: string }) => request.Test;
    }

    const invalidRequests: readonly InvalidRequest[] = [
      {
        name: 'a board id that is not a uuid',
        send: () => owner.http.get(`/boards/${ECHO_MARKER}-not-a-uuid`),
      },
      {
        name: 'a card title of 201 characters',
        send: ({ boardId, columnId }) =>
          owner.http.post(`/boards/${boardId}/cards`).send({
            columnId,
            title: ECHO_MARKER + 'a'.repeat(CARD_TITLE_MAX_LENGTH + 1),
            description: '',
          }),
      },
      {
        name: 'an extra rank field in a card body',
        send: ({ boardId, columnId }) =>
          owner.http
            .post(`/boards/${boardId}/cards`)
            .send({ columnId, title: 'Карточка', description: '', rank: ECHO_MARKER }),
      },
      {
        name: 'a negative WIP limit',
        send: ({ boardId, columnId }) =>
          owner.http.patch(`/boards/${boardId}/columns/${columnId}`).send({ wipLimit: -1 }),
      },
      {
        name: 'a fractional WIP limit',
        send: ({ boardId, columnId }) =>
          owner.http.patch(`/boards/${boardId}/columns/${columnId}`).send({ wipLimit: 1.5 }),
      },
      {
        name: 'a history limit above the maximum',
        send: ({ boardId, cardId }) =>
          owner.http.get(`/boards/${boardId}/cards/${cardId}/events?limit=101`),
      },
    ];

    it.each(invalidRequests)(
      'answers 400 VALIDATION_FAILED for $name without echoing values or a stack',
      async ({ send }) => {
        const board = await createBoard(owner.http, projectId);
        const column = await createColumn(owner.http, board.id);
        const card = await createCard(owner.http, board.id, column.id);

        const response = await send({ boardId: board.id, columnId: column.id, cardId: card.id });

        expect(response.status).toBe(400);
        expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VALIDATION_FAILED');
        expect(response.text).not.toContain(ECHO_MARKER);
        expect(response.text).not.toContain(STACK_TRACE_MARKER);
      },
    );
  });

  describe('C4: internal details stay out of errors', () => {
    it('answers 403 FORBIDDEN with a fixed text for a project that does not exist', async () => {
      const response = await owner.http
        .post(`/projects/${randomUUID()}/boards`)
        .send({ name: 'Доска' });

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      expect(response.text).not.toMatch(/prisma/i);
      expect(response.text).not.toContain(STACK_TRACE_MARKER);
    });
  });

  describe('C5: objects are reachable only through their own board', () => {
    it('answers 404 for every cross-board access and leaves the data of board A unchanged', async () => {
      const boardA = await createBoard(owner.http, projectId, 'A');
      const boardB = await createBoard(owner.http, projectId, 'B');
      const columnA = await createColumn(owner.http, boardA.id, { name: 'Колонка A' });
      const columnB = await createColumn(owner.http, boardB.id, { name: 'Колонка B' });
      const cardA = await createCard(owner.http, boardA.id, columnA.id, { title: 'Карточка A' });
      const viaB = `/boards/${boardB.id}/cards/${cardA.id}`;
      const boardAView = async () =>
        boardViewSchema.parse((await owner.http.get(`/boards/${boardA.id}`)).body);
      const before = await boardAView();

      const responses = await Promise.all([
        owner.http.get(viaB),
        owner.http.patch(viaB).send({ title: 'Взломано', expectedVersion: cardA.version }),
        owner.http
          .post(`${viaB}/move`)
          .send({ toColumnId: columnB.id, expectedVersion: cardA.version }),
        owner.http
          .post(`/boards/${boardA.id}/cards/${cardA.id}/move`)
          .send({ toColumnId: columnB.id, expectedVersion: cardA.version }),
        owner.http.get(`${viaB}/events`),
        owner.http.delete(viaB),
        owner.http
          .post(`/boards/${boardB.id}/cards`)
          .send({ columnId: columnA.id, title: 'Чужая колонка', description: '' }),
        owner.http.patch(`/boards/${boardB.id}/columns/${columnA.id}`).send({ name: 'Взломано' }),
        owner.http.delete(`/boards/${boardB.id}/columns/${columnA.id}`),
      ]);

      expect(responses.map((response) => response.status)).toEqual(Array<number>(9).fill(404));
      for (const response of responses) {
        expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
      }
      expect(await boardAView()).toEqual(before);
      const viewB = boardViewSchema.parse((await owner.http.get(`/boards/${boardB.id}`)).body);
      expect(viewB.cards).toEqual([]);
    });
  });

  describe('C6: concurrent moves cannot exceed a WIP limit', () => {
    it('lets exactly one of two parallel moves into a column with one free slot succeed', async () => {
      const board = await createBoard(owner.http, projectId);
      const source = await createColumn(owner.http, board.id, { name: 'Источник' });
      const limited = await createColumn(owner.http, board.id, { name: 'Ограничена', wipLimit: 2 });
      await createCard(owner.http, board.id, limited.id);
      const first = await createCard(owner.http, board.id, source.id);
      const second = await createCard(owner.http, board.id, source.id);
      const moveInto = (card: { id: string; version: number }) =>
        owner.http
          .post(`/boards/${board.id}/cards/${card.id}/move`)
          .send({ toColumnId: limited.id, expectedVersion: card.version });

      const responses = await Promise.all([moveInto(first), moveInto(second)]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      const rejected = responses.find((response) => response.status === 409);
      expect(apiErrorBodySchema.parse(rejected?.body).error.code).toBe('WIP_LIMIT_EXCEEDED');
      const view = boardViewSchema.parse((await owner.http.get(`/boards/${board.id}`)).body);
      expect(view.cards.filter((card) => card.columnId === limited.id)).toHaveLength(2);
    });
  });

  describe('C7: access management of an organization', () => {
    const SOURCE_ROOT = fileURLToPath(new URL('../../src', import.meta.url));

    function sourceFiles(directory: string): string[] {
      return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return entry.name === 'generated' ? [] : sourceFiles(path);
        return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
      });
    }

    it('lets an owner of another organization read or change nothing of this one', async () => {
      const own = await seedWorkspace(api);
      const stranger = (await seedWorkspace(api)).owner;
      const roleId = await seedRole(api, own.organizationId, 'Закрытая', ['board:view']);
      const invitation = await own.owner.http
        .post(invitationsPath(own.organizationId))
        .send({ email: `guest-${randomUUID()}@example.com`, role: 'viewer' });
      const invitationId = (invitation.body as { invitation: { id: string } }).invitation.id;
      const calls = [
        stranger.http.get(membersPath(own.organizationId)),
        stranger.http
          .patch(membersPath(own.organizationId, `/${own.owner.userId}`))
          .send({ role: 'viewer' }),
        stranger.http.delete(membersPath(own.organizationId, `/${own.owner.userId}`)),
        stranger.http.get(rolesPath(own.organizationId)),
        stranger.http.patch(rolesPath(own.organizationId, `/${roleId}`)).send({ name: 'Моя' }),
        stranger.http.delete(rolesPath(own.organizationId, `/${roleId}`)),
        stranger.http.get(invitationsPath(own.organizationId)),
        stranger.http.delete(invitationsPath(own.organizationId, `/${invitationId}`)),
      ];

      const responses = await Promise.all(calls);

      for (const response of responses) {
        expect(response.status).toBe(403);
        expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
        expect(JSON.stringify(response.body)).not.toContain(own.owner.userId);
      }
      expect(
        await api.prisma.membership.findUnique({
          where: {
            organizationId_userId: { organizationId: own.organizationId, userId: own.owner.userId },
          },
        }),
      ).toMatchObject({ role: 'owner' });
      expect(await api.prisma.organizationRole.count({ where: { id: roleId } })).toBe(1);
      expect(await api.prisma.invitation.count({ where: { id: invitationId } })).toBe(1);
    });

    it('builds no query from text: no raw-SQL escape hatch in the sources', () => {
      const offenders = sourceFiles(SOURCE_ROOT).filter((file) =>
        /queryRawUnsafe|executeRawUnsafe|Prisma\.raw\b/.test(readFileSync(file, 'utf8')),
      );

      expect(offenders).toEqual([]);
    });

    it('takes no invitation token or id from Math.random', () => {
      const offenders = sourceFiles(SOURCE_ROOT).filter((file) =>
        readFileSync(file, 'utf8').includes('Math.random'),
      );

      expect(offenders).toEqual([]);
    });
  });
});
