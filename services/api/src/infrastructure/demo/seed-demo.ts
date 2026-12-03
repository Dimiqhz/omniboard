import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { assertPasswordAcceptable } from '../../domain/identity/password-policy.js';
import { InvalidPasswordError } from '../../domain/errors/invalid-password.error.js';
import { Argon2PasswordHasher } from '../auth/argon2-password-hasher.js';
import { PrismaClient } from '../prisma/generated/client.js';
import { buildDemoOrganization } from './build-demo-organization.js';
import { writeDemoOrganization } from './demo-organization-writer.js';
import { assertSeedAllowed } from './seed-demo-history.js';

function isAcceptablePassword(password: string): boolean {
  try {
    assertPasswordAcceptable(password);
    return true;
  } catch (error) {
    if (error instanceof InvalidPasswordError) return false;
    throw error;
  }
}

const seedEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  DEMO_USER_PASSWORD: z.string().refine(isAcceptablePassword),
});

function describeInvalidKeysWithoutValues(error: z.ZodError): string {
  const keys = new Set(error.issues.map((issue) => String(issue.path[0] ?? 'env')));
  return `Invalid environment: ${[...keys].join(', ')}.`;
}

/**
 * `npm run seed -w services/api`: rewrites the demo organization with members, three projects, 90
 * days of board history, a canvas, chat, pipelines and invoices. All demo accounts get
 * `DEMO_USER_PASSWORD`; a bad environment is rejected before any database access.
 */
export async function main(
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date(),
): Promise<void> {
  assertSeedAllowed(env);
  const parsed = seedEnvSchema.safeParse(env);
  if (!parsed.success) throw new Error(describeInvalidKeysWithoutValues(parsed.error));

  const plan = buildDemoOrganization(now);
  const hasher = new Argon2PasswordHasher();
  const passwordHashes = new Map(
    await Promise.all(
      plan.members.map(async (member): Promise<[string, string]> => [
        member.email,
        await hasher.hash(parsed.data.DEMO_USER_PASSWORD),
      ]),
    ),
  );

  const pool = new Pool({ connectionString: parsed.data.DATABASE_URL, max: 1 });
  const client = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const result = await writeDemoOrganization(client, plan, passwordHashes);
    console.info(
      `Demo organization written: ${String(result.members)} members, ${String(result.projects)} projects, ` +
        `${String(result.cards)} cards, ${String(result.cardEvents)} card events, ` +
        `${String(result.messages)} messages in ${String(result.channels)} channels, ` +
        `${String(result.canvases)} canvas, ${String(result.invoices)} invoices.`,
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
    console.error(error instanceof Error ? error.message : 'seed failed.');
    process.exitCode = 1;
  });
}
