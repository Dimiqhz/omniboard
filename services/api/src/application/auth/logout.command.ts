import type { ICommand } from '@nestjs/cqrs';

export class LogoutCommand implements ICommand {
  /** `undefined` when the request carried no cookie. */
  constructor(readonly refreshToken: string | undefined) {}
}
