import { DomainError } from '../../domain/errors/domain-error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { Prisma } from './generated/client.js';

const UNIQUE_CONSTRAINT_FAILED = 'P2002';
const FOREIGN_KEY_CONSTRAINT_FAILED = 'P2003';
const RECORD_NOT_FOUND = 'P2025';

/**
 * Maps Prisma failures caused by lost races or vanished rows to domain errors (409/404 instead of
 * 500) and returns anything else unchanged. Messages never include Prisma's `meta`, which can name
 * columns and values.
 */
export function translatePrismaError(error: unknown): unknown {
  if (error instanceof DomainError) return error;
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return error;
  switch (error.code) {
    case UNIQUE_CONSTRAINT_FAILED:
      return new VersionConflictError('Another change took this position first.', {
        cause: error,
      });
    case FOREIGN_KEY_CONSTRAINT_FAILED:
    case RECORD_NOT_FOUND:
      return new NotFoundError('The addressed board, column or card does not exist.', {
        cause: error,
      });
    default:
      return error;
  }
}
