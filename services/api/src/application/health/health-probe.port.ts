import type { HealthResponse } from '@omniboard/contracts';

export type HealthProbeName = keyof HealthResponse['checks'];

/** Check of one external dependency: completes without error if the dependency is reachable. */
export interface HealthProbe {
  readonly name: HealthProbeName;
  check(): Promise<void>;
}

export const HEALTH_PROBES = Symbol('HEALTH_PROBES');
