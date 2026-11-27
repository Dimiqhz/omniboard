import { z } from 'zod';
import { AppConfigError } from './app-config.js';

const apiDocsEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  API_DOCS: z.enum(['true', 'false']).optional(),
});

/**
 * Whether Swagger UI and the OpenAPI document are served: always outside production, in production
 * only when `API_DOCS=true`, since they expose the whole API surface.
 */
export function isApiDocsEnabled(env: Readonly<Record<string, string | undefined>>): boolean {
  const result = apiDocsEnvSchema.safeParse(env);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => String(issue.path[0] ?? 'unknown'));
    throw new AppConfigError([...new Set(keys)]);
  }
  const { NODE_ENV: nodeEnv, API_DOCS: apiDocs } = result.data;
  return apiDocs === undefined ? nodeEnv !== 'production' : apiDocs === 'true';
}
