/** Redis commands needed by the board cache; `Redis` from ioredis satisfies it. */
export interface BoardCacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', seconds: number): Promise<unknown>;
  incr(key: string): Promise<number>;
}
