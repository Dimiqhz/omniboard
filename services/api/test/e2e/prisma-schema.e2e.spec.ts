import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { APP_CONFIG, type AppConfig } from '../../src/infrastructure/config/app-config.js';
import { PG_POOL } from '../../src/infrastructure/postgres/postgres.module.js';
import type { PrismaClient } from '../../src/infrastructure/prisma/generated/client.js';
import { PRISMA_CLIENT } from '../../src/infrastructure/prisma/prisma-client.provider.js';
import { PrismaModule } from '../../src/infrastructure/prisma/prisma.module.js';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';

const RANK_CARD_INDEX = 'cards_column_id_rank_active_key';
const RANK_COLUMN_INDEX = 'columns_board_id_rank_active_key';
const WIP_LIMIT_CHECK = 'columns_wip_limit_range';
const LABELS_COUNT_CHECK = 'cards_labels_count';
const NUMBER_POSITIVE_CHECK = 'cards_number_positive';
const ASSIGNEE_FK = 'cards_assignee_id_fkey';
const CARD_BOARD_FK = 'cards_board_id_fkey';
const CANVAS_REVISION_CHECK = 'canvases_revision_non_negative';
const CANVAS_VERSION_CHECK = 'canvas_versions_number_and_revision_range';
const CANVAS_VERSION_NUMBER_INDEX = 'canvas_versions_canvas_id_number_key';
const EMPTY_DOCUMENT = '{"nodes":[],"edges":[]}';

function databaseUrl(): string {
  const url = process.env['DATABASE_URL'];
  if (url === undefined || url === '') {
    throw new Error(
      'DATABASE_URL is required: apply the migrations (prisma migrate deploy) first.',
    );
  }
  return url;
}

async function expectDatabaseError(
  promise: Promise<unknown>,
  code: string,
  constraint?: string,
): Promise<void> {
  const error: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof pg.DatabaseError)) throw new Error('Expected a database error');
  expect(error.code).toBe(code);
  if (constraint !== undefined) expect(error.constraint).toBe(constraint);
}

describe('Prisma schema constraints (e2e)', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl(), max: 2 });
  let organizationId: string;
  let projectId: string;
  let boardId: string;
  const userIds: string[] = [];

  async function insertOne(sql: string, values: readonly unknown[]): Promise<string> {
    const result = await pool.query<{ id: string }>(`${sql} RETURNING id`, [...values]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('INSERT returned no row');
    return row.id;
  }

  async function insertUser(email: string, displayName: string): Promise<string> {
    const id = await insertOne('INSERT INTO users (email, display_name) VALUES ($1, $2)', [
      email,
      displayName,
    ]);
    userIds.push(id);
    return id;
  }

  function insertColumn(rank: string, wipLimit: number | null = null): Promise<string> {
    return insertOne(
      'INSERT INTO columns (board_id, name, rank, wip_limit) VALUES ($1, $2, $3, $4)',
      [boardId, 'Колонка', rank, wipLimit],
    );
  }

  function insertCard(columnId: string, rank: string, archived = false): Promise<string> {
    return insertOne(
      `INSERT INTO cards (board_id, column_id, title, rank, archived_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $5::boolean THEN now() END)`,
      [boardId, columnId, 'Карточка', rank, archived],
    );
  }

  beforeAll(async () => {
    const suffix = randomUUID();
    organizationId = await insertOne('INSERT INTO organizations (name, slug) VALUES ($1, $2)', [
      'Организация',
      `org-${suffix}`,
    ]);
    projectId = await insertOne(
      'INSERT INTO projects (organization_id, key, name) VALUES ($1, $2, $3)',
      [organizationId, 'PRJ', 'Проект'],
    );
    boardId = await insertOne('INSERT INTO boards (project_id, name) VALUES ($1, $2)', [
      projectId,
      'Доска',
    ]);
  });

  afterAll(async () => {
    await pool.query(
      `DELETE FROM cards WHERE board_id IN (
         SELECT b.id FROM boards b JOIN projects p ON p.id = b.project_id WHERE p.organization_id = $1)`,
      [organizationId],
    );
    await pool.query('DELETE FROM projects WHERE organization_id = $1', [organizationId]);
    await pool.query('DELETE FROM organizations WHERE id = $1', [organizationId]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
    await pool.end();
  });

  describe('cards.rank', () => {
    it('rejects two active cards with the same rank in one column', async () => {
      const columnId = await insertColumn('dup-card-col');
      await insertCard(columnId, 'a0');

      await expectDatabaseError(insertCard(columnId, 'a0'), UNIQUE_VIOLATION, RANK_CARD_INDEX);
    });

    it('allows the same rank in different columns', async () => {
      const first = await insertColumn('same-rank-col-1');
      const second = await insertColumn('same-rank-col-2');
      await insertCard(first, 'a0');

      await expect(insertCard(second, 'a0')).resolves.toEqual(expect.any(String));
    });

    it('frees the rank of an archived card', async () => {
      const columnId = await insertColumn('archived-card-col');
      await insertCard(columnId, 'a0', true);

      await expect(insertCard(columnId, 'a0')).resolves.toEqual(expect.any(String));
    });

    it('stores rank with the "C" collation', async () => {
      const result = await pool.query<{ table_name: string; collation_name: string | null }>(
        `SELECT table_name, collation_name FROM information_schema.columns
         WHERE column_name = 'rank' AND table_name IN ('cards', 'columns') ORDER BY table_name`,
      );

      expect(result.rows).toEqual([
        { table_name: 'cards', collation_name: 'C' },
        { table_name: 'columns', collation_name: 'C' },
      ]);
    });

    it('sorts rank bytewise: uppercase before lowercase, digits before letters', async () => {
      const columnId = await insertColumn('sort-col');
      for (const rank of ['a', 'B', 'b', 'A', '1', 'aa']) await insertCard(columnId, rank);

      const result = await pool.query<{ rank: string }>(
        'SELECT rank FROM cards WHERE column_id = $1 ORDER BY rank',
        [columnId],
      );

      expect(result.rows.map((row) => row.rank)).toEqual(['1', 'A', 'B', 'a', 'aa', 'b']);
    });

    it('compares rank bytewise in SQL: B is less than a', async () => {
      const columnId = await insertColumn('compare-col');
      await insertCard(columnId, 'B');

      const result = await pool.query<{ less: boolean }>(
        `SELECT rank < 'a' AS less FROM cards WHERE column_id = $1`,
        [columnId],
      );

      expect(result.rows).toEqual([{ less: true }]);
    });
  });

  describe('cards.number', () => {
    async function newProjectBoard(key: string): Promise<{ projectId: string; boardId: string }> {
      const projectId = await insertOne(
        'INSERT INTO projects (organization_id, key, name) VALUES ($1, $2, $3)',
        [organizationId, key, 'Проект'],
      );
      const board = await insertOne('INSERT INTO boards (project_id, name) VALUES ($1, $2)', [
        projectId,
        'Доска',
      ]);
      return { projectId, boardId: board };
    }

    async function insertNumberedCard(boardOfCard: string, rank: string, archived = false) {
      const column = await insertOne(
        'INSERT INTO columns (board_id, name, rank) VALUES ($1, $2, $3)',
        [boardOfCard, 'Колонка', rank],
      );
      return insertOne(
        `INSERT INTO cards (board_id, column_id, title, rank, archived_at)
         VALUES ($1, $2, 'Карточка', 'a0', CASE WHEN $3::boolean THEN now() END)`,
        [boardOfCard, column, archived],
      );
    }

    async function numberOf(cardId: string): Promise<number> {
      const result = await pool.query<{ number: number }>(
        'SELECT number FROM cards WHERE id = $1',
        [cardId],
      );
      return result.rows[0]?.number ?? Number.NaN;
    }

    it('issues 1, 2, 3 in insertion order within a project, also across its boards', async () => {
      const { projectId, boardId: first } = await newProjectBoard('NUM1');
      const second = await insertOne('INSERT INTO boards (project_id, name) VALUES ($1, $2)', [
        projectId,
        'Вторая доска',
      ]);

      const numbers = [
        await numberOf(await insertNumberedCard(first, 'n1')),
        await numberOf(await insertNumberedCard(second, 'n2')),
        await numberOf(await insertNumberedCard(first, 'n3')),
      ];

      expect(numbers).toEqual([1, 2, 3]);
    });

    it('counts each project on its own', async () => {
      const one = await newProjectBoard('NUM2');
      const other = await newProjectBoard('NUM3');
      await insertNumberedCard(one.boardId, 'p1');
      await insertNumberedCard(one.boardId, 'p2');

      expect(await numberOf(await insertNumberedCard(other.boardId, 'p3'))).toBe(1);
    });

    it('never reuses the number of an archived card', async () => {
      const { boardId: target } = await newProjectBoard('NUM4');
      const archived = await insertNumberedCard(target, 'r1', true);

      const next = await insertNumberedCard(target, 'r2');

      expect([await numberOf(archived), await numberOf(next)]).toEqual([1, 2]);
    });

    it('moves the counter of the project with every card', async () => {
      const { projectId, boardId: target } = await newProjectBoard('NUM5');
      await insertNumberedCard(target, 'c1');
      await insertNumberedCard(target, 'c2');

      const result = await pool.query<{ card_counter: number }>(
        'SELECT card_counter FROM projects WHERE id = $1',
        [projectId],
      );

      expect(result.rows).toEqual([{ card_counter: 2 }]);
    });

    it('gives parallel inserts into one project different numbers', async () => {
      const { boardId: target } = await newProjectBoard('NUM6');
      const column = await insertOne(
        'INSERT INTO columns (board_id, name, rank) VALUES ($1, $2, $3)',
        [target, 'Колонка', 'par'],
      );

      const ids = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          insertOne(
            "INSERT INTO cards (board_id, column_id, title, rank) VALUES ($1, $2, 'К', $3)",
            [target, column, `r${String(index).padStart(2, '0')}`],
          ),
        ),
      );

      const numbers = await Promise.all(ids.map((id) => numberOf(id)));
      expect([...numbers].sort((a, b) => a - b)).toEqual(
        Array.from({ length: 20 }, (_, index) => index + 1),
      );
    });

    it('rejects an explicit number below 1', async () => {
      const { boardId: target } = await newProjectBoard('NUM7');
      const column = await insertOne(
        'INSERT INTO columns (board_id, name, rank) VALUES ($1, $2, $3)',
        [target, 'Колонка', 'neg'],
      );

      await expectDatabaseError(
        pool.query(
          "INSERT INTO cards (board_id, column_id, title, rank, number) VALUES ($1, $2, 'К', 'a0', -1)",
          [target, column],
        ),
        CHECK_VIOLATION,
        NUMBER_POSITIVE_CHECK,
      );
    });

    it('reports a card of a board that does not exist as a foreign key violation', async () => {
      const columnId = await insertColumn('no-board-col');

      await expectDatabaseError(
        pool.query(
          "INSERT INTO cards (board_id, column_id, title, rank) VALUES ($1, $2, 'К', 'a0')",
          [randomUUID(), columnId],
        ),
        FOREIGN_KEY_VIOLATION,
        CARD_BOARD_FK,
      );
    });
  });

  describe('cards.assignee_id and cards.labels', () => {
    function insertCardWith(
      columnId: string,
      rank: string,
      assigneeId: string | null,
      labels: string[],
    ) {
      return insertOne(
        `INSERT INTO cards (board_id, column_id, title, rank, assignee_id, labels)
         VALUES ($1, $2, 'К', $3, $4, $5)`,
        [boardId, columnId, rank, assigneeId, labels],
      );
    }

    it('defaults to no assignee and no labels', async () => {
      const columnId = await insertColumn('defaults-col');
      const cardId = await insertCard(columnId, 'a0');

      const result = await pool.query<{ assignee_id: string | null; labels: string[] }>(
        'SELECT assignee_id, labels FROM cards WHERE id = $1',
        [cardId],
      );

      expect(result.rows).toEqual([{ assignee_id: null, labels: [] }]);
    });

    it('accepts ten labels and rejects eleven', async () => {
      const columnId = await insertColumn('labels-col');
      const labels = Array.from({ length: 11 }, (_, index) => `l${String(index)}`);

      await expect(insertCardWith(columnId, 'a0', null, labels.slice(0, 10))).resolves.toEqual(
        expect.any(String),
      );
      await expectDatabaseError(
        insertCardWith(columnId, 'a1', null, labels),
        CHECK_VIOLATION,
        LABELS_COUNT_CHECK,
      );
    });

    it('rejects an assignee that is not a user', async () => {
      const columnId = await insertColumn('assignee-fk-col');

      await expectDatabaseError(
        insertCardWith(columnId, 'a0', randomUUID(), []),
        FOREIGN_KEY_VIOLATION,
        ASSIGNEE_FK,
      );
    });

    it('clears the assignee of the cards of a user that is deleted', async () => {
      const columnId = await insertColumn('assignee-set-null-col');
      const userId = await insertUser(`gone-${randomUUID()}@example.com`, 'Ушедший');
      const cardId = await insertCardWith(columnId, 'a0', userId, ['bug']);

      await pool.query('DELETE FROM users WHERE id = $1', [userId]);

      const result = await pool.query<{ assignee_id: string | null; labels: string[] }>(
        'SELECT assignee_id, labels FROM cards WHERE id = $1',
        [cardId],
      );
      expect(result.rows).toEqual([{ assignee_id: null, labels: ['bug'] }]);
    });
  });

  describe('columns', () => {
    it('rejects two active columns with the same rank on one board', async () => {
      await insertColumn('dup-column-rank');

      await expectDatabaseError(
        insertColumn('dup-column-rank'),
        UNIQUE_VIOLATION,
        RANK_COLUMN_INDEX,
      );
    });

    it('frees the rank of an archived column', async () => {
      const archivedId = await insertColumn('archived-column-rank');
      await pool.query('UPDATE columns SET archived_at = now() WHERE id = $1', [archivedId]);

      await expect(insertColumn('archived-column-rank')).resolves.toEqual(expect.any(String));
    });

    it.each([1, 999, null])('accepts wip_limit %s', async (wipLimit) => {
      await expect(insertColumn(`wip-ok-${String(wipLimit)}`, wipLimit)).resolves.toEqual(
        expect.any(String),
      );
    });

    it.each([0, -1, 1000])('rejects wip_limit %s', async (wipLimit) => {
      await expectDatabaseError(
        insertColumn(`wip-bad-${String(wipLimit)}`, wipLimit),
        CHECK_VIOLATION,
        WIP_LIMIT_CHECK,
      );
    });

    it('refuses to delete a column that still has cards', async () => {
      const columnId = await insertColumn('restrict-col');
      await insertCard(columnId, 'a0');

      await expectDatabaseError(
        pool.query('DELETE FROM columns WHERE id = $1', [columnId]),
        FOREIGN_KEY_VIOLATION,
        'cards_column_id_fkey',
      );
    });
  });

  describe('card_events', () => {
    async function insertEvent(cardId: string, actorId: string | null): Promise<string> {
      return insertOne(
        `INSERT INTO card_events (card_id, board_id, type, actor_id, occurred_at)
         VALUES ($1, $2, 'created', $3, now())`,
        [cardId, boardId, actorId],
      );
    }

    it('defaults changed_fields to an empty array', async () => {
      const cardId = await insertCard(await insertColumn('events-default-col'), 'a0');
      const eventId = await insertEvent(cardId, null);

      const result = await pool.query<{ changed_fields: string[] }>(
        'SELECT changed_fields FROM card_events WHERE id = $1',
        [eventId],
      );

      expect(result.rows).toEqual([{ changed_fields: [] }]);
    });

    it('keeps the event and nulls the actor when the user is deleted', async () => {
      const cardId = await insertCard(await insertColumn('events-actor-col'), 'a0');
      const userId = await insertUser(`user-${randomUUID()}@example.test`, 'Анна Петрова');
      const eventId = await insertEvent(cardId, userId);

      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
      const result = await pool.query<{ actor_id: string | null }>(
        'SELECT actor_id FROM card_events WHERE id = $1',
        [eventId],
      );

      expect(result.rows).toEqual([{ actor_id: null }]);
    });

    it('deletes events together with a hard-deleted card', async () => {
      const cardId = await insertCard(await insertColumn('events-cascade-col'), 'a0');
      const eventId = await insertEvent(cardId, null);

      await pool.query('DELETE FROM cards WHERE id = $1', [cardId]);
      const result = await pool.query('SELECT 1 FROM card_events WHERE id = $1', [eventId]);

      expect(result.rowCount).toBe(0);
    });

    it('rejects an unknown event type', async () => {
      const cardId = await insertCard(await insertColumn('events-type-col'), 'a0');

      await expectDatabaseError(
        pool.query(
          `INSERT INTO card_events (card_id, board_id, type, occurred_at)
           VALUES ($1, $2, 'deleted', now())`,
          [cardId, boardId],
        ),
        '22P02',
      );
    });
  });

  describe('users.password_hash', () => {
    it('is nullable: a user created without a password is a valid row', async () => {
      const id = await insertUser(`nopass-${randomUUID()}@example.test`, 'Без пароля');

      const result = await pool.query<{ password_hash: string | null }>(
        'SELECT password_hash FROM users WHERE id = $1',
        [id],
      );

      expect(result.rows).toEqual([{ password_hash: null }]);
    });
  });

  describe('login_events', () => {
    const LOGIN_EVENTS_USER_FK = 'login_events_user_id_fkey';

    function insertLoginEvent(
      userId: string | null,
      outcome = 'success',
      userAgent = 'Mozilla/5.0',
    ): Promise<string> {
      return insertOne(
        `INSERT INTO login_events (user_id, outcome, ip, user_agent, occurred_at)
         VALUES ($1, $2, '203.0.113.7', $3, now())`,
        [userId, outcome, userAgent],
      );
    }

    it.each(['success', 'invalid_credentials', 'rate_limited'])(
      'accepts outcome %s',
      async (outcome) => {
        await expect(insertLoginEvent(null, outcome)).resolves.toEqual(expect.any(String));
      },
    );

    it('rejects an unknown outcome', async () => {
      await expectDatabaseError(insertLoginEvent(null, 'banned'), '22P02');
    });

    it('rejects a user agent longer than 256 characters', async () => {
      await expectDatabaseError(insertLoginEvent(null, 'success', 'a'.repeat(257)), '22001');
      await expect(insertLoginEvent(null, 'success', 'a'.repeat(256))).resolves.toEqual(
        expect.any(String),
      );
    });

    it('rejects an event of a user that does not exist', async () => {
      await expectDatabaseError(
        insertLoginEvent(randomUUID()),
        FOREIGN_KEY_VIOLATION,
        LOGIN_EVENTS_USER_FK,
      );
    });

    it('keeps the event and nulls the user when the user is deleted', async () => {
      const userId = await insertUser(`login-${randomUUID()}@example.test`, 'Ольга Ким');
      const eventId = await insertLoginEvent(userId);

      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
      const result = await pool.query<{ user_id: string | null }>(
        'SELECT user_id FROM login_events WHERE id = $1',
        [eventId],
      );

      expect(result.rows).toEqual([{ user_id: null }]);
    });

    it('is indexed by occurred_at, for the retention purge', async () => {
      const result = await pool.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE tablename = 'login_events' ORDER BY indexname`,
      );

      expect(result.rows.map((row) => row.indexname)).toContain('login_events_occurred_at_idx');
    });
  });

  describe('canvases and canvas_versions', () => {
    function insertCanvas(revision = 0): Promise<string> {
      return insertOne(
        'INSERT INTO canvases (project_id, name, revision, document) VALUES ($1, $2, $3, $4::jsonb)',
        [projectId, 'Схема', revision, EMPTY_DOCUMENT],
      );
    }

    function insertVersion(canvasId: string, number: number, revision = 0, createdBy?: string) {
      return insertOne(
        `INSERT INTO canvas_versions (canvas_id, number, label, revision, document, created_by)
         VALUES ($1, $2, 'Снимок', $3, $4::jsonb, $5)`,
        [canvasId, number, revision, EMPTY_DOCUMENT, createdBy ?? null],
      );
    }

    it('starts a canvas at revision 0 with a generated id and timestamps', async () => {
      const id = await insertOne(
        `INSERT INTO canvases (project_id, name, document) VALUES ($1, 'Схема', '{"nodes":[],"edges":[]}')`,
        [projectId],
      );

      const result = await pool.query<{ revision: number; created_at: Date }>(
        'SELECT revision, created_at FROM canvases WHERE id = $1',
        [id],
      );

      expect(result.rows[0]?.revision).toBe(0);
      expect(result.rows[0]?.created_at).toBeInstanceOf(Date);
    });

    it('rejects a negative revision of a canvas and of a version', async () => {
      await expectDatabaseError(insertCanvas(-1), CHECK_VIOLATION, CANVAS_REVISION_CHECK);
      const canvasId = await insertCanvas();

      await expectDatabaseError(
        insertVersion(canvasId, 1, -1),
        CHECK_VIOLATION,
        CANVAS_VERSION_CHECK,
      );
    });

    it('rejects version number 0 and a repeated number within one canvas', async () => {
      const canvasId = await insertCanvas();
      await insertVersion(canvasId, 1);

      await expectDatabaseError(insertVersion(canvasId, 0), CHECK_VIOLATION, CANVAS_VERSION_CHECK);
      await expectDatabaseError(
        insertVersion(canvasId, 1),
        UNIQUE_VIOLATION,
        CANVAS_VERSION_NUMBER_INDEX,
      );
    });

    it('allows the same version number in two canvases', async () => {
      const first = await insertCanvas();
      const second = await insertCanvas();
      await insertVersion(first, 1);

      await expect(insertVersion(second, 1)).resolves.toEqual(expect.any(String));
    });

    it('rejects a canvas of a project that does not exist', async () => {
      await expectDatabaseError(
        pool.query(
          `INSERT INTO canvases (project_id, name, document) VALUES ($1, 'Схема', '{}'::jsonb)`,
          [randomUUID()],
        ),
        FOREIGN_KEY_VIOLATION,
        'canvases_project_id_fkey',
      );
    });

    it('does not accept a document that is not JSON', async () => {
      await expectDatabaseError(
        pool.query(
          `INSERT INTO canvases (project_id, name, document) VALUES ($1, 'Схема', 'not json'::jsonb)`,
          [projectId],
        ),
        '22P02',
      );
    });

    it('deletes the versions with their canvas and the canvas with its project', async () => {
      const ownProject = await insertOne(
        'INSERT INTO projects (organization_id, key, name) VALUES ($1, $2, $3)',
        [organizationId, 'CNV', 'Проект схем'],
      );
      const canvasId = await insertOne(
        'INSERT INTO canvases (project_id, name, document) VALUES ($1, $2, $3::jsonb)',
        [ownProject, 'Схема', EMPTY_DOCUMENT],
      );
      await insertVersion(canvasId, 1);

      await pool.query('DELETE FROM projects WHERE id = $1', [ownProject]);

      const left = await pool.query(
        'SELECT (SELECT count(*) FROM canvases WHERE id = $1) AS canvases, (SELECT count(*) FROM canvas_versions WHERE canvas_id = $1) AS versions',
        [canvasId],
      );
      expect(left.rows[0]).toEqual({ canvases: '0', versions: '0' });
    });

    it('keeps a version when its author is deleted and forgets the author', async () => {
      const authorId = await insertUser(`author-${randomUUID()}@example.test`, 'Автор версии');
      const canvasId = await insertCanvas();
      const versionId = await insertVersion(canvasId, 1, 0, authorId);

      await pool.query('DELETE FROM users WHERE id = $1', [authorId]);

      const result = await pool.query<{ created_by: string | null }>(
        'SELECT created_by FROM canvas_versions WHERE id = $1',
        [versionId],
      );
      expect(result.rows[0]?.created_by).toBeNull();
    });

    it('stores a version as saved by a person unless it says otherwise', async () => {
      const canvasId = await insertCanvas();
      const versionId = await insertVersion(canvasId, 1);

      const result = await pool.query<{ automatic: boolean }>(
        'SELECT automatic FROM canvas_versions WHERE id = $1',
        [versionId],
      );

      expect(result.rows[0]?.automatic).toBe(false);
    });

    it('has an index on the project of a canvas for the list of a project', async () => {
      const result = await pool.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE tablename = 'canvases'`,
      );

      expect(result.rows.map((row) => row.indexname)).toContain('canvases_project_id_idx');
    });
  });

  describe('memberships', () => {
    it('rejects a second membership of one user in one organization', async () => {
      const userId = await insertUser(`member-${randomUUID()}@example.test`, 'Иван Смирнов');
      await pool.query(
        `INSERT INTO memberships (organization_id, user_id, role) VALUES ($1, $2, 'member')`,
        [organizationId, userId],
      );

      await expectDatabaseError(
        pool.query(
          `INSERT INTO memberships (organization_id, user_id, role) VALUES ($1, $2, 'admin')`,
          [organizationId, userId],
        ),
        UNIQUE_VIOLATION,
        'memberships_pkey',
      );
    });
  });

  describe('chat tables', () => {
    const CHANNEL_SHAPE_CHECK = 'chat_channels_kind_shape';
    const LAST_SEQ_CHECK = 'chat_channels_last_seq_non_negative';
    const DIRECT_KEY_INDEX = 'chat_channels_direct_key_key';
    const CHANNEL_NAME_INDEX = 'chat_channels_project_id_name_key';
    const MESSAGE_SEQ_INDEX = 'chat_messages_channel_id_seq_key';
    const CLIENT_MESSAGE_INDEX = 'chat_messages_author_id_client_message_id_key';
    const SEQ_POSITIVE_CHECK = 'chat_messages_seq_positive';
    const BODY_LENGTH_CHECK = 'chat_messages_body_length';
    const CARD_IDS_CHECK = 'chat_messages_card_ids_max';
    const READ_CURSOR_CHECK = 'chat_read_cursors_non_negative';
    const MENTION_PRIMARY_KEY = 'chat_message_mentions_pkey';
    const MESSAGE_CHANNEL_FK = 'chat_messages_channel_id_fkey';

    let chatProjectId: string;
    let authorId: string;

    beforeAll(async () => {
      chatProjectId = await insertOne(
        'INSERT INTO projects (organization_id, key, name) VALUES ($1, $2, $3)',
        [organizationId, 'CHAT', 'Проект чата'],
      );
      authorId = await insertUser(`chat-${randomUUID()}@example.test`, 'Анна Соколова');
    });

    function insertProjectChannel(name = `канал-${randomUUID()}`): Promise<string> {
      return insertOne(
        `INSERT INTO chat_channels (organization_id, project_id, kind, name)
         VALUES ($1, $2, 'project', $3)`,
        [organizationId, chatProjectId, name],
      );
    }

    function insertMessage(
      channelId: string,
      seq: number,
      overrides: { body?: string; clientMessageId?: string; cardIds?: string[] } = {},
    ): Promise<string> {
      return insertOne(
        `INSERT INTO chat_messages (channel_id, seq, author_id, client_message_id, body, card_ids)
         VALUES ($1, $2, $3, $4, $5, $6::uuid[])`,
        [
          channelId,
          seq,
          authorId,
          overrides.clientMessageId ?? randomUUID(),
          overrides.body ?? 'Привет',
          overrides.cardIds ?? [],
        ],
      );
    }

    it('starts a channel at position 0 with a time of creation', async () => {
      const channelId = await insertProjectChannel();

      const { rows } = await pool.query<{ last_seq: string; created_at: Date }>(
        'SELECT last_seq, created_at FROM chat_channels WHERE id = $1',
        [channelId],
      );

      expect(rows[0]?.last_seq).toBe('0');
      expect(rows[0]?.created_at).toBeInstanceOf(Date);
    });

    describe('chat_channels', () => {
      it.each([
        ['a project channel without a name', 'project', true, null, null],
        ['a project channel without a project', 'project', false, 'имя', null],
        ['a project channel with a pair key', 'project', true, 'имя', 'a:b'],
        ['a direct channel with a project', 'direct', true, null, 'a:b'],
        ['a direct channel with a name', 'direct', false, 'имя', 'a:b'],
        ['a direct channel without a pair key', 'direct', false, null, null],
      ])('rejects %s', async (_label, kind, hasProject, name, directKey) => {
        await expectDatabaseError(
          pool.query(
            `INSERT INTO chat_channels (organization_id, kind, project_id, name, direct_key)
             VALUES ($1, $2::chat_channel_kind, CASE WHEN $3::boolean THEN $4::uuid END, $5, $6)`,
            [organizationId, kind, hasProject, chatProjectId, name, directKey],
          ),
          CHECK_VIOLATION,
          CHANNEL_SHAPE_CHECK,
        );
      });

      it('rejects a negative last position', async () => {
        const channelId = await insertProjectChannel();

        await expectDatabaseError(
          pool.query('UPDATE chat_channels SET last_seq = -1 WHERE id = $1', [channelId]),
          CHECK_VIOLATION,
          LAST_SEQ_CHECK,
        );
      });

      it('has one channel per pair key and one per name in a project', async () => {
        const key = `${randomUUID()}:${randomUUID()}`;
        await pool.query(
          `INSERT INTO chat_channels (organization_id, kind, direct_key) VALUES ($1, 'direct', $2)`,
          [organizationId, key],
        );
        const name = `имя-${randomUUID()}`;
        await insertProjectChannel(name);

        await expectDatabaseError(
          pool.query(
            `INSERT INTO chat_channels (organization_id, kind, direct_key) VALUES ($1, 'direct', $2)`,
            [organizationId, key],
          ),
          UNIQUE_VIOLATION,
          DIRECT_KEY_INDEX,
        );
        await expectDatabaseError(insertProjectChannel(name), UNIQUE_VIOLATION, CHANNEL_NAME_INDEX);
      });

      it('lets many direct channels exist, none having a project name', async () => {
        await pool.query(
          `INSERT INTO chat_channels (organization_id, kind, direct_key) VALUES ($1, 'direct', $2)`,
          [organizationId, `${randomUUID()}:x`],
        );
        await expect(
          pool.query(
            `INSERT INTO chat_channels (organization_id, kind, direct_key) VALUES ($1, 'direct', $2)`,
            [organizationId, `${randomUUID()}:y`],
          ),
        ).resolves.toBeDefined();
      });
    });

    describe('chat_messages', () => {
      it('has one message per position of a channel', async () => {
        const channelId = await insertProjectChannel();
        await insertMessage(channelId, 1);

        await expectDatabaseError(insertMessage(channelId, 1), UNIQUE_VIOLATION, MESSAGE_SEQ_INDEX);
        await expect(insertMessage(channelId, 2)).resolves.toBeDefined();
      });

      it('has one message per client id of an author, in whatever channel', async () => {
        const first = await insertProjectChannel();
        const second = await insertProjectChannel();
        const clientMessageId = randomUUID();
        await insertMessage(first, 1, { clientMessageId });

        await expectDatabaseError(
          insertMessage(second, 1, { clientMessageId }),
          UNIQUE_VIOLATION,
          CLIENT_MESSAGE_INDEX,
        );
      });

      it('rejects a position below 1', async () => {
        const channelId = await insertProjectChannel();

        await expectDatabaseError(insertMessage(channelId, 0), CHECK_VIOLATION, SEQ_POSITIVE_CHECK);
      });

      it.each([
        ['an empty body', ''],
        ['a body of 4001 characters', 'я'.repeat(4001)],
      ])('rejects %s', async (_label, body) => {
        const channelId = await insertProjectChannel();

        await expectDatabaseError(
          insertMessage(channelId, 1, { body }),
          CHECK_VIOLATION,
          BODY_LENGTH_CHECK,
        );
      });

      it('accepts a body of 4000 characters and rejects U+0000, which text cannot hold', async () => {
        const channelId = await insertProjectChannel();

        await expect(
          insertMessage(channelId, 1, { body: 'я'.repeat(4000) }),
        ).resolves.toBeDefined();
        const error: unknown = await insertMessage(channelId, 2, { body: 'a\u0000b' }).then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(error).toBeInstanceOf(Error);
      });

      it('accepts 10 linked cards and rejects 11', async () => {
        const channelId = await insertProjectChannel();
        const cards = (count: number) => Array.from({ length: count }, () => randomUUID());

        await expect(insertMessage(channelId, 1, { cardIds: cards(10) })).resolves.toBeDefined();
        await expectDatabaseError(
          insertMessage(channelId, 2, { cardIds: cards(11) }),
          CHECK_VIOLATION,
          CARD_IDS_CHECK,
        );
      });

      it('rejects a message of a channel that does not exist', async () => {
        await expectDatabaseError(
          insertMessage(randomUUID(), 1),
          FOREIGN_KEY_VIOLATION,
          MESSAGE_CHANNEL_FK,
        );
      });
    });

    describe('mentions and read positions', () => {
      it('has one mention per person of a message', async () => {
        const channelId = await insertProjectChannel();
        const messageId = await insertMessage(channelId, 1);
        const insertMention = () =>
          pool.query(
            `INSERT INTO chat_message_mentions (message_id, user_id, channel_id, seq)
             VALUES ($1, $2, $3, 1)`,
            [messageId, authorId, channelId],
          );
        await insertMention();

        await expectDatabaseError(insertMention(), UNIQUE_VIOLATION, MENTION_PRIMARY_KEY);
      });

      it('rejects a negative read position', async () => {
        const channelId = await insertProjectChannel();

        await expectDatabaseError(
          pool.query(
            `INSERT INTO chat_read_cursors (channel_id, user_id, last_read_seq) VALUES ($1, $2, -1)`,
            [channelId, authorId],
          ),
          CHECK_VIOLATION,
          READ_CURSOR_CHECK,
        );
      });
    });

    it('removes messages, mentions, read positions and members together with their channel', async () => {
      const channelId = await insertProjectChannel();
      const messageId = await insertMessage(channelId, 1);
      await pool.query(
        `INSERT INTO chat_message_mentions (message_id, user_id, channel_id, seq) VALUES ($1, $2, $3, 1)`,
        [messageId, authorId, channelId],
      );
      await pool.query(
        `INSERT INTO chat_read_cursors (channel_id, user_id, last_read_seq) VALUES ($1, $2, 1)`,
        [channelId, authorId],
      );
      await pool.query(`INSERT INTO chat_channel_members (channel_id, user_id) VALUES ($1, $2)`, [
        channelId,
        authorId,
      ]);

      await pool.query('DELETE FROM chat_channels WHERE id = $1', [channelId]);

      const counts = await pool.query<{ total: string }>(
        `SELECT (SELECT count(*) FROM chat_messages WHERE channel_id = $1)
              + (SELECT count(*) FROM chat_message_mentions WHERE channel_id = $1)
              + (SELECT count(*) FROM chat_read_cursors WHERE channel_id = $1)
              + (SELECT count(*) FROM chat_channel_members WHERE channel_id = $1) AS total`,
        [channelId],
      );
      expect(counts.rows[0]?.total).toBe('0');
    });
  });
});

describe('PrismaModule (e2e)', () => {
  function testConfig(): AppConfig {
    return {
      nodeEnv: 'test',
      apiHost: '127.0.0.1',
      apiPort: 3000,
      databaseUrl: databaseUrl(),
      redisUrl: 'redis://127.0.0.1:6379',
      jwtAccessSecret: 'schema-test-secret-0123456789abcdef-01',
      apiPublicOrigin: 'http://127.0.0.1:3000',
      authAllowedOrigins: ['http://127.0.0.1:5173'],
      trustProxy: 0,
      loginLimitPerIp: 30,
      loginLimitPerEmail: 10,
      loginLimitWindowSeconds: 900,
      healthLimitPerMinute: 60,
      webhookLimitPerMinute: 120,
      githubToken: undefined,
      gitlabToken: undefined,
      gitlabBaseUrl: 'https://gitlab.com',
      githubWebhookSecret: undefined,
      gitlabWebhookToken: undefined,
      ciAllowedOwners: [],
    };
  }

  async function createModule() {
    return Test.createTestingModule({ imports: [PrismaModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(testConfig())
      .compile();
  }

  it('queries through the shared PG_POOL and keeps the pool open for its owner', async () => {
    const moduleRef = await createModule();
    await moduleRef.init();
    const prisma = moduleRef.get<PrismaClient>(PRISMA_CLIENT);
    const pool = moduleRef.get<pg.Pool>(PG_POOL);
    const slug = `prisma-${randomUUID()}`;

    try {
      const created = await prisma.organization.create({ data: { name: 'Организация', slug } });
      const found = await prisma.organization.findUniqueOrThrow({ where: { slug } });
      const viaPool = await pool.query('SELECT id FROM organizations WHERE slug = $1', [slug]);

      expect(found.id).toBe(created.id);
      expect(viaPool.rows).toEqual([{ id: created.id }]);
    } finally {
      await prisma.organization.deleteMany({ where: { slug } });
      await moduleRef.close();
    }
  });

  it('reports a duplicate active card rank as a Prisma unique error', async () => {
    const moduleRef = await createModule();
    await moduleRef.init();
    const prisma = moduleRef.get<PrismaClient>(PRISMA_CLIENT);
    const slug = `prisma-rank-${randomUUID()}`;

    try {
      const organization = await prisma.organization.create({
        data: { name: 'Организация', slug },
      });
      const project = await prisma.project.create({
        data: { organizationId: organization.id, key: 'RNK', name: 'Проект' },
      });
      const board = await prisma.board.create({ data: { projectId: project.id, name: 'Доска' } });
      const column = await prisma.column.create({
        data: { boardId: board.id, name: 'Колонка', rank: 'a0' },
      });
      const cardData = { boardId: board.id, columnId: column.id, title: 'Карточка', rank: 'a0' };
      await prisma.card.create({ data: cardData });

      await expect(prisma.card.create({ data: cardData })).rejects.toMatchObject({
        code: 'P2002',
      });
    } finally {
      await prisma.card.deleteMany({ where: { board: { project: { organization: { slug } } } } });
      await prisma.project.deleteMany({ where: { organization: { slug } } });
      await prisma.organization.deleteMany({ where: { slug } });
      await moduleRef.close();
    }
  });

  it('closes the shared pool exactly once on shutdown', async () => {
    const moduleRef = await createModule();
    await moduleRef.init();
    const pool = moduleRef.get<pg.Pool>(PG_POOL);

    await moduleRef.close();

    expect(pool.ended).toBe(true);
  });
});

describe('Prisma schema of roles, memberships and invitations (e2e)', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl(), max: 2 });
  const organizationIds: string[] = [];
  const userIds: string[] = [];
  const HEX_HASH = 'a'.repeat(64);

  async function insertOne(sql: string, values: readonly unknown[]): Promise<string> {
    const result = await pool.query<{ id: string }>(`${sql} RETURNING id`, [...values]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('INSERT returned no row');
    return row.id;
  }

  async function insertOrganization(): Promise<string> {
    const id = await insertOne('INSERT INTO organizations (name, slug) VALUES ($1, $2)', [
      'Организация',
      `schema-${randomUUID()}`,
    ]);
    organizationIds.push(id);
    return id;
  }

  async function insertUser(): Promise<string> {
    const id = await insertOne('INSERT INTO users (email, display_name) VALUES ($1, $2)', [
      `schema-${randomUUID()}@example.com`,
      'Пользователь',
    ]);
    userIds.push(id);
    return id;
  }

  function insertRole(
    organizationId: string,
    name: string,
    permissions: readonly string[] | null = [],
  ): Promise<string> {
    return insertOne(
      'INSERT INTO organization_roles (organization_id, name, name_normalized, permissions) VALUES ($1, $2, $3, $4)',
      [organizationId, name, name.toLowerCase(), permissions],
    );
  }

  function insertMembership(
    organizationId: string,
    userId: string,
    role: string,
    customRoleId: string | null,
  ): Promise<unknown> {
    return pool.query(
      'INSERT INTO memberships (organization_id, user_id, role, custom_role_id) VALUES ($1, $2, $3, $4)',
      [organizationId, userId, role, customRoleId],
    );
  }

  function insertInvitation(
    organizationId: string,
    overrides: { role?: string; email?: string; tokenHash?: string; customRoleId?: string } = {},
  ): Promise<unknown> {
    return pool.query(
      `INSERT INTO invitations (organization_id, email, role, custom_role_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + interval '7 days')`,
      [
        organizationId,
        overrides.email ?? `guest-${randomUUID()}@example.com`,
        overrides.role ?? 'member',
        overrides.customRoleId ?? null,
        overrides.tokenHash ?? randomUUID().replaceAll('-', '').repeat(2),
      ],
    );
  }

  afterAll(async () => {
    await pool.query('DELETE FROM invitations WHERE organization_id = ANY($1)', [organizationIds]);
    await pool.query('DELETE FROM memberships WHERE organization_id = ANY($1)', [organizationIds]);
    await pool.query('DELETE FROM organization_roles WHERE organization_id = ANY($1)', [
      organizationIds,
    ]);
    await pool.query('DELETE FROM organizations WHERE id = ANY($1)', [organizationIds]);
    await pool.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
    await pool.end();
  });

  describe('organization_roles', () => {
    it('keeps a role name unique inside an organization, and only there', async () => {
      const first = await insertOrganization();
      const second = await insertOrganization();
      await insertRole(first, 'Аналитик');

      await expectDatabaseError(
        insertRole(first, 'Аналитик'),
        UNIQUE_VIOLATION,
        'organization_roles_organization_id_name_normalized_key',
      );
      await expect(insertRole(second, 'Аналитик')).resolves.toEqual(expect.any(String));
    });

    it.each([['board:manage'], ['card:write'], ['board:view '], ['BOARD:VIEW']])(
      'refuses the permission %j that is not in the matrix',
      async (permission) => {
        const organizationId = await insertOrganization();

        await expectDatabaseError(
          insertRole(organizationId, 'Роль', ['board:view', permission]),
          CHECK_VIOLATION,
          'organization_roles_permissions_check',
        );
      },
    );

    it('refuses an empty permission list being NULL', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertRole(organizationId, 'Роль', null),
        CHECK_VIOLATION,
        'organization_roles_permissions_check',
      );
    });

    it('accepts every permission of the matrix at once', async () => {
      const organizationId = await insertOrganization();
      const all = (
        await pool.query<{ definition: string }>(
          `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
           WHERE conname = 'organization_roles_permissions_check'`,
        )
      ).rows[0]?.definition.match(/'[a-z]+:[a-z]+'/g);

      const permissions = (all ?? []).map((quoted) => quoted.slice(1, -1));

      expect(permissions).toHaveLength(28);
      await expect(insertRole(organizationId, 'Всё', permissions)).resolves.toEqual(
        expect.any(String),
      );
    });

    it('refuses an empty name and a name over 60 characters', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertRole(organizationId, ''),
        CHECK_VIOLATION,
        'organization_roles_name_check',
      );
      await expectDatabaseError(
        insertRole(organizationId, 'я'.repeat(61)),
        CHECK_VIOLATION,
        'organization_roles_name_check',
      );
    });
  });

  describe('memberships.custom_role_id', () => {
    it('stays NULL for a member who has no custom role, and joined_at is set by default', async () => {
      const organizationId = await insertOrganization();
      const userId = await insertUser();

      await insertMembership(organizationId, userId, 'member', null);

      const row = (
        await pool.query<{ custom_role_id: string | null; joined_at: Date }>(
          'SELECT custom_role_id, joined_at FROM memberships WHERE organization_id = $1',
          [organizationId],
        )
      ).rows[0];
      expect(row?.custom_role_id).toBeNull();
      expect(row?.joined_at).toBeInstanceOf(Date);
    });

    it('refuses to delete a role a member holds (ON DELETE RESTRICT)', async () => {
      const organizationId = await insertOrganization();
      const roleId = await insertRole(organizationId, 'Занятая');
      await insertMembership(organizationId, await insertUser(), 'member', roleId);

      await expectDatabaseError(
        pool.query('DELETE FROM organization_roles WHERE id = $1', [roleId]),
        FOREIGN_KEY_VIOLATION,
      );
    });

    it('refuses a role of another organization: the foreign key is composite', async () => {
      const own = await insertOrganization();
      const other = await insertOrganization();
      const foreignRoleId = await insertRole(other, 'Чужая');

      await expectDatabaseError(
        insertMembership(own, await insertUser(), 'member', foreignRoleId),
        FOREIGN_KEY_VIOLATION,
        'memberships_organization_id_custom_role_id_fkey',
      );
    });

    it.each(['owner', 'admin'])('refuses a custom role on the system role %s', async (role) => {
      const organizationId = await insertOrganization();
      const roleId = await insertRole(organizationId, 'Роль');

      await expectDatabaseError(
        insertMembership(organizationId, await insertUser(), role, roleId),
        CHECK_VIOLATION,
        'memberships_custom_role_check',
      );
    });

    it.each(['member', 'viewer'])('accepts a custom role on %s', async (role) => {
      const organizationId = await insertOrganization();
      const roleId = await insertRole(organizationId, 'Роль');

      await expect(
        insertMembership(organizationId, await insertUser(), role, roleId),
      ).resolves.toBeDefined();
    });
  });

  describe('invitations', () => {
    it('keeps one open invitation per email in an organization', async () => {
      const organizationId = await insertOrganization();
      const email = `guest-${randomUUID()}@example.com`;
      await insertInvitation(organizationId, { email });

      await expectDatabaseError(
        insertInvitation(organizationId, { email }),
        UNIQUE_VIOLATION,
        'invitations_organization_id_email_key',
      );
    });

    it('keeps the hash of a token unique', async () => {
      const first = await insertOrganization();
      const second = await insertOrganization();
      await insertInvitation(first, { tokenHash: HEX_HASH });

      await expectDatabaseError(
        insertInvitation(second, { tokenHash: HEX_HASH }),
        UNIQUE_VIOLATION,
        'invitations_token_hash_key',
      );
    });

    it('refuses an invitation for an owner', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertInvitation(organizationId, { role: 'owner' }),
        CHECK_VIOLATION,
        'invitations_role_check',
      );
    });

    it.each(['short', 'A'.repeat(64), 'g'.repeat(64), `${'a'.repeat(63)} `])(
      'refuses %j as a token hash: only a lower-case sha256 in hex fits',
      async (tokenHash) => {
        const organizationId = await insertOrganization();

        await expectDatabaseError(
          insertInvitation(organizationId, { tokenHash }),
          CHECK_VIOLATION,
          'invitations_token_hash_check',
        );
      },
    );

    it('refuses an email that is not lower-case', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertInvitation(organizationId, { email: 'Guest@Example.com' }),
        CHECK_VIOLATION,
        'invitations_email_check',
      );
    });

    it('refuses a role of another organization', async () => {
      const own = await insertOrganization();
      const foreignRoleId = await insertRole(await insertOrganization(), 'Чужая');

      await expectDatabaseError(
        insertInvitation(own, { customRoleId: foreignRoleId }),
        FOREIGN_KEY_VIOLATION,
        'invitations_organization_id_custom_role_id_fkey',
      );
    });

    it('refuses to delete a role that a pending invitation names', async () => {
      const organizationId = await insertOrganization();
      const roleId = await insertRole(organizationId, 'Приглашённая');
      await insertInvitation(organizationId, { customRoleId: roleId });

      await expectDatabaseError(
        pool.query('DELETE FROM organization_roles WHERE id = $1', [roleId]),
        FOREIGN_KEY_VIOLATION,
      );
    });
  });

  describe('billing', () => {
    function insertInvoice(
      organizationId: string,
      fields: { number?: string; amountKopecks?: number; seats?: number; periodDays?: number } = {},
    ): Promise<string> {
      return insertOne(
        `INSERT INTO invoices (organization_id, number, plan, seats, amount_kopecks, period_start, period_end)
         VALUES ($1, $2, 'team', $3, $4, '2026-11-01T00:00:00Z',
                 '2026-11-01T00:00:00Z'::timestamptz + make_interval(days => $5))`,
        [
          organizationId,
          fields.number ?? 'DEMO-000001',
          fields.seats ?? 5,
          fields.amountKopecks ?? 345_000,
          fields.periodDays ?? 30,
        ],
      );
    }

    it('starts an organization on the free plan with five seats', async () => {
      const organizationId = await insertOrganization();

      const result = await pool.query<{ plan: string; seat_count: number; has_anchor: boolean }>(
        'SELECT plan, seat_count, billing_period_start IS NOT NULL AS has_anchor FROM organizations WHERE id = $1',
        [organizationId],
      );

      expect(result.rows).toEqual([{ plan: 'free', seat_count: 5, has_anchor: true }]);
    });

    it('rejects a plan the catalog does not know', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        pool.query(`UPDATE organizations SET plan = 'enterprise' WHERE id = $1`, [organizationId]),
        '22P02',
      );
    });

    it.each([0, -3])('rejects seat_count %s', async (seatCount) => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        pool.query('UPDATE organizations SET seat_count = $2 WHERE id = $1', [
          organizationId,
          seatCount,
        ]),
        CHECK_VIOLATION,
        'organizations_seat_count_check',
      );
    });

    it('stores an invoice as paid in the demo by default', async () => {
      const organizationId = await insertOrganization();
      const id = await insertInvoice(organizationId);

      const result = await pool.query<{ status: string }>(
        'SELECT status FROM invoices WHERE id = $1',
        [id],
      );

      expect(result.rows).toEqual([{ status: 'paid_demo' }]);
    });

    it('rejects a negative amount', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertInvoice(organizationId, { amountKopecks: -1 }),
        CHECK_VIOLATION,
        'invoices_amount_kopecks_check',
      );
    });

    it('accepts a zero amount: a move to the free plan is an invoice for nothing', async () => {
      const organizationId = await insertOrganization();

      await expect(insertInvoice(organizationId, { amountKopecks: 0 })).resolves.toEqual(
        expect.any(String),
      );
    });

    it('rejects no seats on an invoice', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertInvoice(organizationId, { seats: 0 }),
        CHECK_VIOLATION,
        'invoices_seats_check',
      );
    });

    it('rejects a period that does not end after it starts', async () => {
      const organizationId = await insertOrganization();

      await expectDatabaseError(
        insertInvoice(organizationId, { periodDays: 0 }),
        CHECK_VIOLATION,
        'invoices_period_check',
      );
    });

    it('keeps the number of an invoice unique inside an organization only', async () => {
      const first = await insertOrganization();
      const second = await insertOrganization();
      await insertInvoice(first);

      await expectDatabaseError(
        insertInvoice(first),
        UNIQUE_VIOLATION,
        'invoices_organization_id_number_key',
      );
      await expect(insertInvoice(second)).resolves.toEqual(expect.any(String));
    });

    it('rejects an invoice of an organization that does not exist', async () => {
      await expectDatabaseError(
        insertInvoice(randomUUID()),
        FOREIGN_KEY_VIOLATION,
        'invoices_organization_id_fkey',
      );
    });

    it('goes with its organization', async () => {
      const organizationId = await insertOrganization();
      await insertInvoice(organizationId);

      await pool.query('DELETE FROM organizations WHERE id = $1', [organizationId]);

      const result = await pool.query('SELECT 1 FROM invoices WHERE organization_id = $1', [
        organizationId,
      ]);
      expect(result.rows).toEqual([]);
    });
  });
});
