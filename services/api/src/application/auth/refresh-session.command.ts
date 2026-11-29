import type { ICommand } from '@nestjs/cqrs';

export class RefreshSessionCommand implements ICommand {
  constructor(readonly refreshToken: string) {}
}
