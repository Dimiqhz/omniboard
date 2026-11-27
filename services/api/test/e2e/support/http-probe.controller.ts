import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { createBoardRequestSchema, type CreateBoardRequest } from '@omniboard/contracts';
import { z } from 'zod';
import { NotFoundError } from '../../../src/domain/errors/not-found.error.js';
import { VersionConflictError } from '../../../src/domain/errors/version-conflict.error.js';
import { ZodValidationPipe } from '../../../src/presentation/http/zod-validation.pipe.js';

export const SECRET_FAILURE_TEXT = 'password=hunter2 at /srv/api/secret.ts';

/** Test-only routes for e2e tests that throw what real handlers throw. */
@Controller('probe')
export class HttpProbeController {
  @Get('items/:id')
  getItem(@Param('id', new ZodValidationPipe(z.uuid())) id: string): { id: string } {
    return { id };
  }

  @Post('boards')
  createBoard(
    @Body(new ZodValidationPipe(createBoardRequestSchema)) body: CreateBoardRequest,
  ): CreateBoardRequest {
    return body;
  }

  @Get('missing')
  missing(): never {
    throw new NotFoundError('board 42 is not in this scope');
  }

  @Get('conflict')
  conflict(): never {
    throw new VersionConflictError('card version is stale');
  }

  @Get('boom')
  boom(): never {
    throw new Error(SECRET_FAILURE_TEXT);
  }
}
