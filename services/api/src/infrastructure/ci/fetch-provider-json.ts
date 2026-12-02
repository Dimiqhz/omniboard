import { Logger } from '@nestjs/common';
import type { z } from 'zod';
import { CiProviderUnavailableError } from '../../domain/errors/ci-provider-unavailable.error.js';
import type { CiFetch } from './ci-fetch.token.js';

export const PROVIDER_TIMEOUT_MS = 5000;
const BYTES_PER_MEBIBYTE = 1_048_576;
export const PROVIDER_RESPONSE_MAX_BYTES = BYTES_PER_MEBIBYTE;

const logger = new Logger('CiProvider');

export interface ProviderRequest<Value> {
  readonly provider: 'github' | 'gitlab';
  readonly fetch: CiFetch;
  /** Built by the adapter from a fixed host and encoded path segments. */
  readonly url: URL;
  /** Includes the `Authorization` header; never logged or included in errors. */
  readonly headers: Readonly<Record<string, string>>;
  /** Fields not named in the schema are dropped. */
  readonly schema: z.ZodType<Value>;
}

function unavailable(provider: string, reason: string): CiProviderUnavailableError {
  logger.warn({ event: 'ci_provider_failed', provider, reason });
  return new CiProviderUnavailableError(`The ${provider} CI provider is unavailable.`);
}

async function readBounded(response: Response, provider: string): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (declared > PROVIDER_RESPONSE_MAX_BYTES) throw unavailable(provider, 'body_too_large');
  if (response.body === null) throw unavailable(provider, 'empty_body');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    const chunk: unknown = result.value;
    if (!(chunk instanceof Uint8Array)) throw unavailable(provider, 'unexpected_chunk');
    received += chunk.byteLength;
    if (received > PROVIDER_RESPONSE_MAX_BYTES) {
      await reader.cancel();
      throw unavailable(provider, 'body_too_large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Performs one provider GET with a 5 s deadline, a 1 MiB body cap and schema validation; redirects
 * are refused so the token cannot reach another host. Every failure is a
 * `CiProviderUnavailableError` without provider text.
 */
export async function fetchProviderJson<Value>(request: ProviderRequest<Value>): Promise<Value> {
  const { provider } = request;
  let body: string;
  try {
    const response = await request.fetch(request.url, {
      method: 'GET',
      headers: request.headers,
      redirect: 'error',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw unavailable(provider, `status_${String(response.status)}`);
    }
    body = await readBounded(response, provider);
  } catch (error) {
    if (error instanceof CiProviderUnavailableError) throw error;
    throw unavailable(provider, error instanceof Error ? error.name : 'unknown');
  }
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw unavailable(provider, 'invalid_json');
  }
  const parsed = request.schema.safeParse(json);
  if (!parsed.success) throw unavailable(provider, 'unexpected_shape');
  return parsed.data;
}
