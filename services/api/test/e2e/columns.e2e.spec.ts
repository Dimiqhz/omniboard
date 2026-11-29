import { randomUUID } from 'node:crypto';
import { apiErrorBodySchema, boardViewSchema, columnSchema } from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { errorCodeOf } from './support/error-code.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import { seedWorkspace, type TestMember } from './support/workspace-fixtures.js';

describe('Columns REST (e2e)', () => {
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

  async function columnOrder(boardId: string): Promise<string[]> {
    const response = await owner.http.get(`/boards/${boardId}`);
    return boardViewSchema.parse(response.body).columns.map((column) => column.id);
  }

  it('creates columns with and without a WIP limit and appends them in order', async () => {
    const board = await createBoard(owner.http, projectId);

    const response = await owner.http
      .post(`/boards/${board.id}/columns`)
      .send({ name: '  Backlog  ', wipLimit: 3 });

    expect(response.status).toBe(201);
    const first = columnSchema.parse(response.body);
    expect(first).toMatchObject({ boardId: board.id, name: 'Backlog', wipLimit: 3 });
    const second = await createColumn(owner.http, board.id, { name: 'В работе' });
    expect(second.wipLimit).toBeNull();
    expect(await columnOrder(board.id)).toEqual([first.id, second.id]);
  });

  it('answers 403 when the board does not exist', async () => {
    const response = await owner.http
      .post(`/boards/${randomUUID()}/columns`)
      .send({ name: 'Колонка', wipLimit: null });

    expect(response.status).toBe(403);
    expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
  });

  it('answers 400 for a missing wipLimit field', async () => {
    const board = await createBoard(owner.http, projectId);

    const response = await owner.http.post(`/boards/${board.id}/columns`).send({ name: 'Колонка' });

    expect(response.status).toBe(400);
  });

  it('renames a column and sets, then clears, its WIP limit', async () => {
    const board = await createBoard(owner.http, projectId);
    const column = await createColumn(owner.http, board.id, { name: 'Старая' });
    const path = `/boards/${board.id}/columns/${column.id}`;

    const renamed = await owner.http.patch(path).send({ name: 'Новая', wipLimit: 2 });
    const cleared = await owner.http.patch(path).send({ wipLimit: null });

    expect(renamed.status).toBe(200);
    expect(columnSchema.parse(renamed.body)).toMatchObject({ name: 'Новая', wipLimit: 2 });
    expect(columnSchema.parse(cleared.body)).toMatchObject({ name: 'Новая', wipLimit: null });
  });

  it('moves a column after and before its neighbours', async () => {
    const board = await createBoard(owner.http, projectId);
    const first = await createColumn(owner.http, board.id, { name: 'Первая' });
    const second = await createColumn(owner.http, board.id, { name: 'Вторая' });
    const third = await createColumn(owner.http, board.id, { name: 'Третья' });

    const toEnd = await owner.http
      .patch(`/boards/${board.id}/columns/${first.id}`)
      .send({ afterColumnId: third.id });
    const toStart = await owner.http
      .patch(`/boards/${board.id}/columns/${third.id}`)
      .send({ beforeColumnId: second.id });

    expect(toEnd.status).toBe(200);
    expect(toStart.status).toBe(200);
    expect(await columnOrder(board.id)).toEqual([third.id, second.id, first.id]);
  });

  it('answers 422 INVALID_POSITION when the neighbour is the column itself', async () => {
    const board = await createBoard(owner.http, projectId);
    const column = await createColumn(owner.http, board.id);

    const response = await owner.http
      .patch(`/boards/${board.id}/columns/${column.id}`)
      .send({ afterColumnId: column.id });

    expect(response.status).toBe(422);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('INVALID_POSITION');
  });

  it('answers 400 for an empty change set', async () => {
    const board = await createBoard(owner.http, projectId);
    const column = await createColumn(owner.http, board.id);

    const response = await owner.http.patch(`/boards/${board.id}/columns/${column.id}`).send({});

    expect(response.status).toBe(400);
  });

  it('answers 404 when the column does not exist', async () => {
    const board = await createBoard(owner.http, projectId);

    const response = await owner.http
      .patch(`/boards/${board.id}/columns/${randomUUID()}`)
      .send({ name: 'Имя' });

    expect(response.status).toBe(404);
  });

  it('archives an empty column on delete: 204, hidden from the board, row kept', async () => {
    const board = await createBoard(owner.http, projectId);
    const kept = await createColumn(owner.http, board.id, { name: 'Остаётся' });
    const removed = await createColumn(owner.http, board.id, { name: 'Удаляется' });

    const response = await owner.http.delete(`/boards/${board.id}/columns/${removed.id}`);

    expect(response.status).toBe(204);
    expect(await columnOrder(board.id)).toEqual([kept.id]);
    const row = await api.prisma.column.findUniqueOrThrow({ where: { id: removed.id } });
    expect(row.archivedAt).not.toBeNull();
  });

  it('answers 409 COLUMN_NOT_EMPTY when the column holds a card, and keeps the column', async () => {
    const board = await createBoard(owner.http, projectId);
    const column = await createColumn(owner.http, board.id);
    await createCard(owner.http, board.id, column.id);

    const response = await owner.http.delete(`/boards/${board.id}/columns/${column.id}`);

    expect(response.status).toBe(409);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('COLUMN_NOT_EMPTY');
    expect(await columnOrder(board.id)).toEqual([column.id]);
  });
});
