import { describe, expect, it } from 'vitest';

import { MEMBERSHIPS_MAX_COUNT, currentUserProfileSchema } from './current-user-profile.js';
import { currentUserSchema } from './current-user.js';
import { loginRequestSchema } from './login-request.js';
import { registerRequestSchema } from './register-request.js';
import { sessionResponseSchema } from './session-response.js';

const userId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

const validRegister = {
  email: 'anna.sokolova@example.com',
  password: 'correct horse battery',
  displayName: 'Анна Соколова',
  organizationName: 'Северный контур',
  consentAccepted: true,
};

function omitKey(source: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source).filter(([name]) => name !== key));
}

describe('registerRequestSchema', () => {
  it('refuses a request without the consent or with it declined', () => {
    expect(registerRequestSchema.safeParse(omitKey(validRegister, 'consentAccepted')).success).toBe(
      false,
    );
    expect(
      registerRequestSchema.safeParse({ ...validRegister, consentAccepted: false }).success,
    ).toBe(false);
  });

  it.each(['on', 'true', 1, null])(
    'refuses %j as the consent: only the boolean true counts',
    (value) => {
      expect(
        registerRequestSchema.safeParse({ ...validRegister, consentAccepted: value }).success,
      ).toBe(false);
    },
  );

  it('accepts a valid request', () => {
    expect(registerRequestSchema.parse(validRegister)).toEqual(validRegister);
  });

  it('trims and lower-cases the email', () => {
    const parsed = registerRequestSchema.parse({
      ...validRegister,
      email: '  Anna.Sokolova@Example.COM ',
    });
    expect(parsed.email).toBe('anna.sokolova@example.com');
  });

  it('trims display and organization names', () => {
    const parsed = registerRequestSchema.parse({
      ...validRegister,
      displayName: '  Анна  ',
      organizationName: '  Контур ',
    });
    expect(parsed.displayName).toBe('Анна');
    expect(parsed.organizationName).toBe('Контур');
  });

  it('keeps whitespace inside the password untouched', () => {
    const password = '  twelve spaces  ';
    expect(registerRequestSchema.parse({ ...validRegister, password }).password).toBe(password);
  });

  it('rejects an unknown field', () => {
    expect(registerRequestSchema.safeParse({ ...validRegister, role: 'owner' }).success).toBe(
      false,
    );
  });

  it('rejects a missing field', () => {
    expect(
      registerRequestSchema.safeParse(omitKey(validRegister, 'organizationName')).success,
    ).toBe(false);
  });

  it('rejects a malformed email', () => {
    expect(
      registerRequestSchema.safeParse({ ...validRegister, email: 'not-an-email' }).success,
    ).toBe(false);
  });

  it('accepts an email of exactly 254 characters', () => {
    const local = 'a'.repeat(64);
    const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;
    const email = `${local}@${domain}`;
    expect(email).toHaveLength(254);
    expect(registerRequestSchema.safeParse({ ...validRegister, email }).success).toBe(true);
  });

  it('rejects an email longer than 254 characters', () => {
    const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.com`;
    expect(email.length).toBeGreaterThan(254);
    expect(registerRequestSchema.safeParse({ ...validRegister, email }).success).toBe(false);
  });

  it('accepts a password of 12 and of 128 characters', () => {
    expect(
      registerRequestSchema.safeParse({ ...validRegister, password: 'a'.repeat(12) }).success,
    ).toBe(true);
    expect(
      registerRequestSchema.safeParse({ ...validRegister, password: 'a'.repeat(128) }).success,
    ).toBe(true);
  });

  it('rejects a password of 11 and of 129 characters', () => {
    expect(
      registerRequestSchema.safeParse({ ...validRegister, password: 'a'.repeat(11) }).success,
    ).toBe(false);
    expect(
      registerRequestSchema.safeParse({ ...validRegister, password: 'a'.repeat(129) }).success,
    ).toBe(false);
  });

  it('rejects a blank display name and a blank organization name', () => {
    expect(registerRequestSchema.safeParse({ ...validRegister, displayName: '   ' }).success).toBe(
      false,
    );
    expect(
      registerRequestSchema.safeParse({ ...validRegister, organizationName: '' }).success,
    ).toBe(false);
  });

  it('accepts names of 80 characters and rejects 81', () => {
    for (const field of ['displayName', 'organizationName'] as const) {
      expect(
        registerRequestSchema.safeParse({ ...validRegister, [field]: 'я'.repeat(80) }).success,
      ).toBe(true);
      expect(
        registerRequestSchema.safeParse({ ...validRegister, [field]: 'я'.repeat(81) }).success,
      ).toBe(false);
    }
  });

  it('rejects non-string values', () => {
    expect(
      registerRequestSchema.safeParse({ ...validRegister, password: 123456789012 }).success,
    ).toBe(false);
  });
});

describe('loginRequestSchema', () => {
  it('accepts a valid request and normalises the email', () => {
    expect(loginRequestSchema.parse({ email: ' Anna@Example.com ', password: 'x' })).toEqual({
      email: 'anna@example.com',
      password: 'x',
    });
  });

  it('accepts a short password so that a wrong guess is answered by the server, not by validation', () => {
    expect(
      loginRequestSchema.safeParse({ email: 'anna@example.com', password: 'short' }).success,
    ).toBe(true);
  });

  it('rejects an empty password and one longer than 128 characters', () => {
    expect(loginRequestSchema.safeParse({ email: 'anna@example.com', password: '' }).success).toBe(
      false,
    );
    expect(
      loginRequestSchema.safeParse({ email: 'anna@example.com', password: 'a'.repeat(129) })
        .success,
    ).toBe(false);
  });

  it('rejects an unknown field', () => {
    expect(
      loginRequestSchema.safeParse({ email: 'anna@example.com', password: 'x', remember: true })
        .success,
    ).toBe(false);
  });

  it('rejects a malformed email', () => {
    expect(loginRequestSchema.safeParse({ email: 'anna', password: 'x' }).success).toBe(false);
  });
});

describe('currentUserSchema', () => {
  const user = { id: userId, email: 'anna@example.com', displayName: 'Анна' };

  it('accepts a user', () => {
    expect(currentUserSchema.parse(user)).toEqual(user);
  });

  it('rejects an unknown field such as a password hash', () => {
    expect(currentUserSchema.safeParse({ ...user, passwordHash: 'x' }).success).toBe(false);
  });

  it('rejects a non-uuid id', () => {
    expect(currentUserSchema.safeParse({ ...user, id: '42' }).success).toBe(false);
  });
});

describe('currentUserProfileSchema', () => {
  const organizationId = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
  const profile = {
    id: userId,
    email: 'anna@example.com',
    displayName: 'Анна',
    memberships: [{ organizationId, organizationName: 'Северный контур', role: 'owner' }],
  };

  it('accepts a user with memberships and with none', () => {
    expect(currentUserProfileSchema.parse(profile)).toEqual(profile);
    expect(currentUserProfileSchema.parse({ ...profile, memberships: [] }).memberships).toEqual([]);
  });

  it('rejects a profile without the memberships list', () => {
    expect(currentUserProfileSchema.safeParse(omitKey(profile, 'memberships')).success).toBe(false);
  });

  it('rejects an unknown role and an unknown membership field', () => {
    const [membership] = profile.memberships;
    expect(
      currentUserProfileSchema.safeParse({
        ...profile,
        memberships: [{ ...membership, role: 'root' }],
      }).success,
    ).toBe(false);
    expect(
      currentUserProfileSchema.safeParse({
        ...profile,
        memberships: [{ ...membership, customRoleId: 'x' }],
      }).success,
    ).toBe(false);
  });

  it('rejects a non-uuid organization id and an empty organization name', () => {
    const [membership] = profile.memberships;
    for (const broken of [{ organizationId: '42' }, { organizationName: '  ' }]) {
      expect(
        currentUserProfileSchema.safeParse({
          ...profile,
          memberships: [{ ...membership, ...broken }],
        }).success,
      ).toBe(false);
    }
  });

  it('bounds the list', () => {
    const [membership] = profile.memberships;
    const tooMany = Array.from({ length: MEMBERSHIPS_MAX_COUNT + 1 }, () => membership);
    expect(currentUserProfileSchema.safeParse({ ...profile, memberships: tooMany }).success).toBe(
      false,
    );
  });
});

describe('sessionResponseSchema', () => {
  const session = {
    accessToken: 'header.payload.signature',
    expiresInSeconds: 900,
    user: { id: userId, email: 'anna@example.com', displayName: 'Анна' },
  };

  it('accepts a session', () => {
    expect(sessionResponseSchema.parse(session)).toEqual(session);
  });

  it('rejects an empty access token', () => {
    expect(sessionResponseSchema.safeParse({ ...session, accessToken: '' }).success).toBe(false);
  });

  it('rejects a non-positive or fractional lifetime', () => {
    expect(sessionResponseSchema.safeParse({ ...session, expiresInSeconds: 0 }).success).toBe(
      false,
    );
    expect(sessionResponseSchema.safeParse({ ...session, expiresInSeconds: 1.5 }).success).toBe(
      false,
    );
  });

  it('rejects an unknown field such as a refresh token', () => {
    expect(sessionResponseSchema.safeParse({ ...session, refreshToken: 'x.y' }).success).toBe(
      false,
    );
  });
});
