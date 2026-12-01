import type { ICommand } from '@nestjs/cqrs';

export class RegisterUserCommand implements ICommand {
  constructor(
    readonly email: string,
    readonly password: string,
    readonly displayName: string,
    readonly organizationName: string,
    readonly hasConsent: boolean,
  ) {}
}
