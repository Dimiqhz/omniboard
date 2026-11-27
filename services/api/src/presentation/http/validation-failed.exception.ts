import { BadRequestException } from '@nestjs/common';

/**
 * Request input failed schema validation; `fields` holds field paths only, never submitted values.
 */
export class ValidationFailedException extends BadRequestException {
  constructor(readonly fields: readonly string[]) {
    super('Request validation failed');
  }
}
