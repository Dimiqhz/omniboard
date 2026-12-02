import * as z from 'zod';

export const REALTIME_SCHEMA_VERSION = 1;

export const realtimeSchemaVersionSchema = z.literal(REALTIME_SCHEMA_VERSION);
