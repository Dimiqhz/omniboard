import { randomUUID } from 'node:crypto';
import { apiErrorBodySchema, boardSchema, boardViewSchema } from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiTestApp, seedProject, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';

describe('Boards REST (e2e)', () => {
  let api: ApiTestApp;
  let projectId: string;

  beforeAll(async () => {
    api = await createApiTestApp();
    ({ projectId } = await seedProject(api.prisma));
  });

  afterAll(async () => {
    await api.app.close();
  });

  it('creates a board in an existing project and answers 201 with the board', async () => {
    const response = await request(api.server)
      .post(`/projects/${projectId}/boards`)
      .send({ name: '  Разработка  ' });

    expect(response.status).toBe(201);
    const board = boardSchema.parse(response.body);
    expect(board.projectId).toBe(projectId);
    expect(board.name).toBe('Разработка');
  });

  it('answers 404 NOT_FOUND when the project does not exist', async () => {
    const response = await request(api.server)
      .post(`/projects/${randomUUID()}/boards`)
      .send({ name: 'Доска' });

    expect(response.status).toBe(404);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('answers 400 VALIDATION_FAILED for a blank name', async () => {
    const response = await request(api.server)
      .post(`/projects/${projectId}/boards`)
      .send({ name: '   ' });

    expect(response.status).toBe(400);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VALIDATION_FAILED');
  });

  it('reads the whole board with columns and cards in rank order', async () => {
    const board = await createBoard(api.server, projectId, 'Порядок');
    const first = await createColumn(api.server, board.id, { name: 'Первая' });
    const third = await createColumn(api.server, board.id, {
      name: 'Третья',
      afterColumnId: first.id,
    });
    const second = await createColumn(api.server, board.id, {
      name: 'Вторая',
      afterColumnId: first.id,
    });
    const lastCard = await createCard(api.server, board.id, first.id, { title: 'Последняя' });
    const firstCard = await createCard(api.server, board.id, first.id, {
      title: 'Первая',
      beforeCardId: lastCard.id,
    });

    const response = await request(api.server).get(`/boards/${board.id}`);

    expect(response.status).toBe(200);
    const view = boardViewSchema.parse(response.body);
    expect(view.board.id).toBe(board.id);
    expect(view.columns.map((column) => column.id)).toEqual([first.id, second.id, third.id]);
    expect(view.cards.map((card) => card.id)).toEqual([firstCard.id, lastCard.id]);
  });

  it('answers 404 NOT_FOUND for a board that does not exist', async () => {
    const response = await request(api.server).get(`/boards/${randomUUID()}`);

    expect(response.status).toBe(404);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('renames a board and shows the new name on the next read', async () => {
    const board = await createBoard(api.server, projectId, 'Старое имя');

    const response = await request(api.server)
      .patch(`/boards/${board.id}`)
      .send({ name: 'Новое имя' });

    expect(response.status).toBe(200);
    expect(boardSchema.parse(response.body).name).toBe('Новое имя');
    const view = boardViewSchema.parse((await request(api.server).get(`/boards/${board.id}`)).body);
    expect(view.board.name).toBe('Новое имя');
  });

  it('answers 404 when renaming a board that does not exist', async () => {
    const response = await request(api.server)
      .patch(`/boards/${randomUUID()}`)
      .send({ name: 'Имя' });

    expect(response.status).toBe(404);
  });

  it('archives a board on delete: 204, hidden from reads, row kept with archived_at', async () => {
    const board = await createBoard(api.server, projectId, 'Удаляемая');

    const deleted = await request(api.server).delete(`/boards/${board.id}`);

    expect(deleted.status).toBe(204);
    expect(deleted.text).toBe('');
    expect((await request(api.server).get(`/boards/${board.id}`)).status).toBe(404);
    const row = await api.prisma.board.findUniqueOrThrow({ where: { id: board.id } });
    expect(row.archivedAt).not.toBeNull();
  });

  it('answers 404 when the board is already deleted', async () => {
    const board = await createBoard(api.server, projectId, 'Дважды');
    await request(api.server).delete(`/boards/${board.id}`);

    const response = await request(api.server).delete(`/boards/${board.id}`);

    expect(response.status).toBe(404);
  });
});
