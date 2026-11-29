import type { ICommand } from '@nestjs/cqrs';

export class LogoutAllCommand implements ICommand {
  constructor(readonly userId: string) {}
}
