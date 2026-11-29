import {
  DISPLAY_NAME_MAX_LENGTH as CONTRACT_DISPLAY_NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH as CONTRACT_EMAIL_MAX_LENGTH,
  ORGANIZATION_NAME_MAX_LENGTH as CONTRACT_ORGANIZATION_NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH as CONTRACT_PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH as CONTRACT_PASSWORD_MIN_LENGTH,
} from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { EMAIL_MAX_LENGTH } from './email-address.js';
import { DISPLAY_NAME_MAX_LENGTH, ORGANIZATION_NAME_MAX_LENGTH } from './new-account.js';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './password-policy.js';

describe('identity limits', () => {
  it('equal the limits validated at the HTTP boundary', () => {
    expect({
      email: EMAIL_MAX_LENGTH,
      displayName: DISPLAY_NAME_MAX_LENGTH,
      organizationName: ORGANIZATION_NAME_MAX_LENGTH,
      passwordMin: PASSWORD_MIN_LENGTH,
      passwordMax: PASSWORD_MAX_LENGTH,
    }).toEqual({
      email: CONTRACT_EMAIL_MAX_LENGTH,
      displayName: CONTRACT_DISPLAY_NAME_MAX_LENGTH,
      organizationName: CONTRACT_ORGANIZATION_NAME_MAX_LENGTH,
      passwordMin: CONTRACT_PASSWORD_MIN_LENGTH,
      passwordMax: CONTRACT_PASSWORD_MAX_LENGTH,
    });
  });
});
