import { describe, expect, it } from 'vitest';
import { ConsentRequiredError } from './consent-required.error.js';
import { AnalyticsRangeTooLargeError } from './analytics-range-too-large.error.js';
import { AlreadyMemberError } from './already-member.error.js';
import { ColumnNotEmptyError } from './column-not-empty.error.js';
import { DomainError } from './domain-error.js';
import { EmailTakenError } from './email-taken.error.js';
import { ForbiddenError } from './forbidden.error.js';
import { InvalidCredentialsError } from './invalid-credentials.error.js';
import { InvalidCanvasOperationError } from './invalid-canvas-operation.error.js';
import { InvalidEmailError } from './invalid-email.error.js';
import { InvalidProjectKeyError } from './invalid-project-key.error.js';
import { OrganizationRequiredError } from './organization-required.error.js';
import { ProjectKeyTakenError } from './project-key-taken.error.js';
import { InvalidNameError } from './invalid-name.error.js';
import { InvalidPasswordError } from './invalid-password.error.js';
import { InvalidPositionError } from './invalid-position.error.js';
import { InvalidWipLimitError } from './invalid-wip-limit.error.js';
import { InvalidPlanChangeError } from './invalid-plan-change.error.js';
import { InvalidRoleAssignmentError } from './invalid-role-assignment.error.js';
import { InvalidSessionError } from './invalid-session.error.js';
import { InvitationInvalidError } from './invitation-invalid.error.js';
import { LastOwnerRequiredError } from './last-owner-required.error.js';
import { LimitExceededError } from './limit-exceeded.error.js';
import { NotFoundError } from './not-found.error.js';
import { PermissionDependencyError } from './permission-dependency.error.js';
import { PlanDowngradeBlockedError } from './plan-downgrade-blocked.error.js';
import { PlanLimitExceededError } from './plan-limit-exceeded.error.js';
import { RateLimitedError } from './rate-limited.error.js';
import { RefreshReuseDetectedError } from './refresh-reuse-detected.error.js';
import { RoleInUseError } from './role-in-use.error.js';
import { RoleNameTakenError } from './role-name-taken.error.js';
import { VersionConflictError } from './version-conflict.error.js';
import { WipLimitExceededError } from './wip-limit-exceeded.error.js';

describe('domain errors', () => {
  it.each([
    [NotFoundError, 'NOT_FOUND'],
    [WipLimitExceededError, 'WIP_LIMIT_EXCEEDED'],
    [VersionConflictError, 'VERSION_CONFLICT'],
    [ColumnNotEmptyError, 'COLUMN_NOT_EMPTY'],
    [InvalidPositionError, 'INVALID_POSITION'],
    [LimitExceededError, 'LIMIT_EXCEEDED'],
    [InvalidNameError, 'INVALID_NAME'],
    [InvalidWipLimitError, 'INVALID_WIP_LIMIT'],
    [InvalidCredentialsError, 'INVALID_CREDENTIALS'],
    [InvalidSessionError, 'INVALID_SESSION'],
    [RefreshReuseDetectedError, 'REFRESH_REUSE_DETECTED'],
    [ForbiddenError, 'FORBIDDEN'],
    [EmailTakenError, 'EMAIL_TAKEN'],
    [ConsentRequiredError, 'CONSENT_REQUIRED'],
    [InvalidEmailError, 'INVALID_EMAIL'],
    [InvalidPasswordError, 'INVALID_PASSWORD'],
    [LastOwnerRequiredError, 'LAST_OWNER_REQUIRED'],
    [RoleNameTakenError, 'ROLE_NAME_TAKEN'],
    [RoleInUseError, 'ROLE_IN_USE'],
    [PermissionDependencyError, 'PERMISSION_DEPENDENCY'],
    [InvitationInvalidError, 'INVITATION_INVALID'],
    [AlreadyMemberError, 'ALREADY_MEMBER'],
    [InvalidRoleAssignmentError, 'INVALID_ROLE_ASSIGNMENT'],
    [InvalidPlanChangeError, 'INVALID_PLAN_CHANGE'],
    [InvalidProjectKeyError, 'INVALID_PROJECT_KEY'],
    [OrganizationRequiredError, 'ORGANIZATION_REQUIRED'],
    [ProjectKeyTakenError, 'PROJECT_KEY_TAKEN'],
    [InvalidCanvasOperationError, 'INVALID_CANVAS_OPERATION'],
  ])('%o is a DomainError with its own code %s', (ErrorClass, code) => {
    const error = new ErrorClass('boom');

    expect(error).toBeInstanceOf(DomainError);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(code);
    expect(error.name).toBe(ErrorClass.name);
    expect(error.message).toBe('boom');
  });

  it('RateLimitedError carries the wait and its own code', () => {
    const error = new RateLimitedError('slow down', 42);

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSeconds).toBe(42);
  });

  it('AnalyticsRangeTooLargeError names the limit and its own code', () => {
    const error = new AnalyticsRangeTooLargeError(50_000);

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('ANALYTICS_RANGE_TOO_LARGE');
    expect(error.maxEvents).toBe(50_000);
    expect(error.message).toContain('50000');
  });

  it('PlanLimitExceededError names the resource, the limit and the plan', () => {
    const error = new PlanLimitExceededError('boards', 3, 'free');

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('PLAN_LIMIT_EXCEEDED');
    expect([error.resource, error.limit, error.plan]).toEqual(['boards', 3, 'free']);
  });

  it('PlanDowngradeBlockedError carries what does not fit the target plan', () => {
    const violations = [{ resource: 'seats' as const, limit: 5, used: 9 }];
    const error = new PlanDowngradeBlockedError('free', violations);

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('PLAN_DOWNGRADE_BLOCKED');
    expect([error.plan, error.violations]).toEqual(['free', violations]);
  });
});
