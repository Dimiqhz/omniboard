/** Login attempt limits; they come from the environment, so the adapter side provides them. */
export interface LoginRateLimits {
  readonly perIp: number;
  readonly perEmail: number;
  readonly windowSeconds: number;
}

export const LOGIN_RATE_LIMITS = Symbol('LOGIN_RATE_LIMITS');
