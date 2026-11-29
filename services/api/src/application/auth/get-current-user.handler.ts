import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { CurrentUser } from '@omniboard/contracts';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { GetCurrentUserQuery } from './get-current-user.query.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from './user-account-repository.port.js';

@QueryHandler(GetCurrentUserQuery)
export class GetCurrentUserHandler implements IQueryHandler<GetCurrentUserQuery, CurrentUser> {
  constructor(@Inject(USER_ACCOUNT_REPOSITORY) private readonly accounts: UserAccountRepository) {}

  async execute(query: GetCurrentUserQuery): Promise<CurrentUser> {
    const user = await this.accounts.findById(query.userId);
    if (user === null) {
      throw new InvalidSessionError('User no longer exists.');
    }
    return user;
  }
}
