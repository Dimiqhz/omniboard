import { describe, expect, it } from 'vitest';
import { LastOwnerRequiredError } from '../errors/last-owner-required.error.js';
import { assertOwnerRemains } from './last-owner.js';

describe('assertOwnerRemains', () => {
  it('refuses to take the only owner away', () => {
    expect(() => {
      assertOwnerRemains({ ownerCount: 1, isTargetOwner: true, isTargetOwnerAfter: false });
    }).toThrow(LastOwnerRequiredError);
  });

  it('refuses when there is no owner counted at all', () => {
    expect(() => {
      assertOwnerRemains({ ownerCount: 0, isTargetOwner: true, isTargetOwnerAfter: false });
    }).toThrow(LastOwnerRequiredError);
  });

  it('lets one of two owners go', () => {
    expect(() => {
      assertOwnerRemains({ ownerCount: 2, isTargetOwner: true, isTargetOwnerAfter: false });
    }).not.toThrow();
  });

  it('lets the only owner stay an owner', () => {
    expect(() => {
      assertOwnerRemains({ ownerCount: 1, isTargetOwner: true, isTargetOwnerAfter: true });
    }).not.toThrow();
  });

  it('does not care about the owners when the target is not one', () => {
    expect(() => {
      assertOwnerRemains({ ownerCount: 1, isTargetOwner: false, isTargetOwnerAfter: false });
    }).not.toThrow();
  });

  it('lets a member become an owner', () => {
    expect(() => {
      assertOwnerRemains({ ownerCount: 1, isTargetOwner: false, isTargetOwnerAfter: true });
    }).not.toThrow();
  });
});
