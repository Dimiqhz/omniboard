/** The Redis commands the runs cache needs; ioredis `Redis` satisfies it. */
export interface CiCacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: 'EX', seconds: number): Promise<unknown>;
  del(key: string): Promise<number>;
}
