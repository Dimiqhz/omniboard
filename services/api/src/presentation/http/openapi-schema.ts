import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

type JsonRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Structurally checks for an OpenAPI schema: the `openapi-3.0` target yields a single string
 * `type`, while zod's typings also allow `type` arrays.
 */
function isOpenApiSchema(value: unknown): value is SchemaObject {
  if (!isRecord(value)) return false;
  if (value['type'] !== undefined && typeof value['type'] !== 'string') return false;
  const { items, properties, additionalProperties } = value;
  if (items !== undefined && !isOpenApiSchema(items)) return false;
  if (isRecord(properties) && !Object.values(properties).every(isOpenApiSchema)) return false;
  if (isRecord(additionalProperties) && !isOpenApiSchema(additionalProperties)) return false;
  return ['allOf', 'anyOf', 'oneOf'].every((key) => {
    const variants = value[key];
    return variants === undefined || (Array.isArray(variants) && variants.every(isOpenApiSchema));
  });
}

/**
 * Builds the OpenAPI schema from a contracts zod schema, so documentation cannot drift from
 * validation.
 */
export function toOpenApiSchema(schema: z.ZodType, io: 'input' | 'output'): SchemaObject {
  const generated: unknown = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io,
    unrepresentable: 'any',
  });
  if (!isOpenApiSchema(generated)) {
    throw new TypeError('Zod produced a schema that is not valid OpenAPI 3.0');
  }
  return generated;
}
