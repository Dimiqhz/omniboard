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
    const projectId = await insertOne(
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
