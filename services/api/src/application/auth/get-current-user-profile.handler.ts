import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { CurrentUserProfile } from '@omniboard/contracts';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { GetCurrentUserProfileQuery } from './get-current-user-profile.query.js';
import {
  USER_ACCOUNT_REPOSITORY,
  type UserAccountRepository,
} from './user-account-repository.port.js';

@QueryHandler(GetCurrentUserProfileQuery)
export class GetCurrentUserProfileHandler implements IQueryHandler<
  GetCurrentUserProfileQuery,
  CurrentUserProfile
> {
  constructor(@Inject(USER_ACCOUNT_REPOSITORY) private readonly accounts: UserAccountRepository) {}

  async execute(query: GetCurrentUserProfileQuery): Promise<CurrentUserProfile> {
    const [user, memberships] = await Promise.all([
      this.accounts.findById(query.userId),
      this.accounts.listMemberships(query.userId),
    ]);
    if (user === null) {
      throw new InvalidSessionError('User no longer exists.');
    }
    return { ...user, memberships };
  }
}
