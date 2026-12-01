import { Prisma, type PrismaClient } from './generated/client.js';
import { seqOf } from './prisma-chat-rows.js';

/** A client or a transaction that can run raw SQL. */
export type RawSqlRunner = Pick<PrismaClient, '$queryRaw'>;

/**
 * Moves the read position forward in one statement, so concurrent calls keep the larger value and
 * it never moves back. Returns the resulting position.
 */
export async function advanceReadPosition(
  runner: RawSqlRunner,
  channelId: string,
  userId: string,
  seq: number,
): Promise<number> {
  const rows = await runner.$queryRaw<{ last_read_seq: bigint }[]>(Prisma.sql`
    INSERT INTO chat_read_cursors (channel_id, user_id, last_read_seq)
    VALUES (${channelId}::uuid, ${userId}::uuid, ${BigInt(seq)}::bigint)
    ON CONFLICT (channel_id, user_id)
    DO UPDATE SET last_read_seq = GREATEST(chat_read_cursors.last_read_seq, EXCLUDED.last_read_seq)
    RETURNING last_read_seq`);
  const [row] = rows;
  if (row === undefined) throw new Error('The read position was not stored.');
  return seqOf(row.last_read_seq);
}

/** Counts, per given channel, the mentions of `userId` after their read position. */
export async function countUnreadMentions(
  runner: RawSqlRunner,
  userId: string,
  channelIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (channelIds.length === 0) return new Map();
  const rows = await runner.$queryRaw<{ channel_id: string; mention_count: bigint }[]>(Prisma.sql`
    SELECT m.channel_id, COUNT(*) AS mention_count
    FROM chat_message_mentions m
    LEFT JOIN chat_read_cursors r ON r.channel_id = m.channel_id AND r.user_id = m.user_id
    WHERE m.user_id = ${userId}::uuid
      AND m.channel_id IN (${Prisma.join(channelIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND m.seq > COALESCE(r.last_read_seq, 0)
    GROUP BY m.channel_id`);
  return new Map(rows.map((row) => [row.channel_id, seqOf(row.mention_count)]));
}
