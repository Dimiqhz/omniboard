import { randomUUID } from 'node:crypto';
import {
  CARD_TITLE_MAX_LENGTH,
  apiErrorBodySchema,
  boardViewSchema,
  cardSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiTestApp, seedProject, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';

const STACK_TRACE_MARKER = '    at ';
const INJECTION_TITLE = "x'); DROP TABLE cards; --";
const ECHO_MARKER = 'echo-marker-7f3a';

describe('API security regressions (e2e)', () => {
  let api: ApiTestApp;
  let projectId: string;

  beforeAll(async () => {
    api = await createApiTestApp();
    ({ projectId } = await seedProject(api.prisma));
  });

  afterAll(async () => {
    await api.app.close();
  });

  describe('C1: SQL injection through user text', () => {
    it('stores and returns a hostile title verbatim and keeps the cards table', async () => {
      const board = await createBoard(api.server, projectId);
      const column = await createColumn(api.server, board.id);

      const created = await request(api.server).post(`/boards/${board.id}/cards`).send({
        columnId: column.id,
        title: INJECTION_TITLE,
        description: "'; DELETE FROM cards;",
      });
      const card = cardSchema.parse(created.body);
      const read = await request(api.server).get(`/boards/${board.id}/cards/${card.id}`);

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
        send: () => request(api.server).get(`/boards/${ECHO_MARKER}-not-a-uuid`),
      },
      {
        name: 'a card title of 201 characters',
        send: ({ boardId, columnId }) =>
          request(api.server)
            .post(`/boards/${boardId}/cards`)
            .send({
              columnId,
              title: ECHO_MARKER + 'a'.repeat(CARD_TITLE_MAX_LENGTH + 1),
              description: '',
            }),
      },
      {
        name: 'an extra rank field in a card body',
        send: ({ boardId, columnId }) =>
          request(api.server)
            .post(`/boards/${boardId}/cards`)
            .send({ columnId, title: 'Карточка', description: '', rank: ECHO_MARKER }),
      },
      {
        name: 'a negative WIP limit',
        send: ({ boardId, columnId }) =>
          request(api.server)
            .patch(`/boards/${boardId}/columns/${columnId}`)
            .send({ wipLimit: -1 }),
      },
      {
        name: 'a fractional WIP limit',
        send: ({ boardId, columnId }) =>
          request(api.server)
            .patch(`/boards/${boardId}/columns/${columnId}`)
            .send({ wipLimit: 1.5 }),
      },
      {
        name: 'a history limit above the maximum',
        send: ({ boardId, cardId }) =>
          request(api.server).get(`/boards/${boardId}/cards/${cardId}/events?limit=101`),
      },
    ];

    it.each(invalidRequests)(
      'answers 400 VALIDATION_FAILED for $name without echoing values or a stack',
      async ({ send }) => {
        const board = await createBoard(api.server, projectId);
        const column = await createColumn(api.server, board.id);
        const card = await createCard(api.server, board.id, column.id);

        const response = await send({ boardId: board.id, columnId: column.id, cardId: card.id });

        expect(response.status).toBe(400);
        expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VALIDATION_FAILED');
        expect(response.text).not.toContain(ECHO_MARKER);
        expect(response.text).not.toContain(STACK_TRACE_MARKER);
      },
    );
  });

  describe('C4: internal details stay out of errors', () => {
    it('answers 404 NOT_FOUND with a fixed text for a project that does not exist', async () => {
      const response = await request(api.server)
        .post(`/projects/${randomUUID()}/boards`)
        .send({ name: 'Доска' });

      expect(response.status).toBe(404);
      expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
      expect(response.text).not.toMatch(/prisma/i);
      expect(response.text).not.toContain(STACK_TRACE_MARKER);
    });
  });

  describe('C5: objects are reachable only through their own board', () => {
    it('answers 404 for every cross-board access and leaves the data of board A unchanged', async () => {
      const boardA = await createBoard(api.server, projectId, 'A');
      const boardB = await createBoard(api.server, projectId, 'B');
      const columnA = await createColumn(api.server, boardA.id, { name: 'Колонка A' });
      const columnB = await createColumn(api.server, boardB.id, { name: 'Колонка B' });
      const cardA = await createCard(api.server, boardA.id, columnA.id, { title: 'Карточка A' });
      const viaB = `/boards/${boardB.id}/cards/${cardA.id}`;
      const boardAView = async () =>
        boardViewSchema.parse((await request(api.server).get(`/boards/${boardA.id}`)).body);
      const before = await boardAView();

      const responses = await Promise.all([
        request(api.server).get(viaB),
        request(api.server).patch(viaB).send({ title: 'Взломано', expectedVersion: cardA.version }),
        request(api.server)
          .post(`${viaB}/move`)
          .send({ toColumnId: columnB.id, expectedVersion: cardA.version }),
        request(api.server)
          .post(`/boards/${boardA.id}/cards/${cardA.id}/move`)
          .send({ toColumnId: columnB.id, expectedVersion: cardA.version }),
        request(api.server).get(`${viaB}/events`),
        request(api.server).delete(viaB),
        request(api.server)
          .post(`/boards/${boardB.id}/cards`)
          .send({ columnId: columnA.id, title: 'Чужая колонка', description: '' }),
        request(api.server)
          .patch(`/boards/${boardB.id}/columns/${columnA.id}`)
          .send({ name: 'Взломано' }),
        request(api.server).delete(`/boards/${boardB.id}/columns/${columnA.id}`),
      ]);

      expect(responses.map((response) => response.status)).toEqual(Array<number>(9).fill(404));
      for (const response of responses) {
        expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
      }
      expect(await boardAView()).toEqual(before);
      const viewB = boardViewSchema.parse(
        (await request(api.server).get(`/boards/${boardB.id}`)).body,
      );
      expect(viewB.cards).toEqual([]);
    });
  });

  describe('C6: concurrent moves cannot exceed a WIP limit', () => {
    it('lets exactly one of two parallel moves into a column with one free slot succeed', async () => {
      const board = await createBoard(api.server, projectId);
      const source = await createColumn(api.server, board.id, { name: 'Источник' });
      const limited = await createColumn(api.server, board.id, { name: 'Ограничена', wipLimit: 2 });
      await createCard(api.server, board.id, limited.id);
      const first = await createCard(api.server, board.id, source.id);
      const second = await createCard(api.server, board.id, source.id);
      const moveInto = (card: { id: string; version: number }) =>
        request(api.server)
          .post(`/boards/${board.id}/cards/${card.id}/move`)
          .send({ toColumnId: limited.id, expectedVersion: card.version });

      const responses = await Promise.all([moveInto(first), moveInto(second)]);

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
      const rejected = responses.find((response) => response.status === 409);
      expect(apiErrorBodySchema.parse(rejected?.body).error.code).toBe('WIP_LIMIT_EXCEEDED');
      const view = boardViewSchema.parse(
        (await request(api.server).get(`/boards/${board.id}`)).body,
      );
      expect(view.cards.filter((card) => card.columnId === limited.id)).toHaveLength(2);
    });
  });
});
