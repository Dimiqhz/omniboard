import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { PrismaClient } from '../prisma/generated/client.js';
import { writeDemoHistory } from './demo-history-writer.js';
import { generateDemoHistory } from './generate-demo-history.js';

const DEFAULT_SEED = 20_261_201;

/**
 * The seed run was refused, for example under `NODE_ENV=production`; nothing has been read or
 * written.
 */
export class DemoSeedRefusedError extends Error {
  constructor() {
    super('demo:history refuses to run with NODE_ENV=production.');
    this.name = 'DemoSeedRefusedError';
  }
}

/** Refuses to write demo data to a production instance. */
export function assertSeedAllowed(env: NodeJS.ProcessEnv): void {
  if (env.NODE_ENV === 'production') throw new DemoSeedRefusedError();
}

const seedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DEMO_HISTORY_SEED: z.coerce.number().int().min(0).default(DEFAULT_SEED),
  DEMO_HISTORY_OWNER_EMAIL: z.email().optional(),
});

/** Returns the names of invalid keys, never their values (the URL carries a password). */
function describeInvalidKeys(error: z.ZodError): string {
  const keys = new Set(error.issues.map((issue) => String(issue.path[0] ?? 'env')));
  return `Invalid environment: ${[...keys].join(', ')}.`;
}

/**
 * Entry point of `npm run demo:history -w services/api` (after a build): generates 90 days of card
 * history and writes it as the demo project of the demo organization, replacing the previous run.
 */
export async function main(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  assertSeedAllowed(env);
  const parsed = seedEnvSchema.safeParse(env);
  if (!parsed.success) throw new Error(describeInvalidKeys(parsed.error));

  const pool = new Pool({ connectionString: parsed.data.DATABASE_URL, max: 1 });
  const client = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const history = generateDemoHistory(parsed.data.DEMO_HISTORY_SEED, new Date());
    const result = await writeDemoHistory(client, history, {
      ownerEmail: parsed.data.DEMO_HISTORY_OWNER_EMAIL,
    });
    console.info(
      `Demo history written: ${String(result.cards)} cards, ${String(result.events)} events, project ${result.projectId}.`,
    );
  } finally {
    await client.$disconnect();
    await pool.end();
  }
}

const isEntryPoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'demo:history failed.');
    process.exitCode = 1;
  });
}
