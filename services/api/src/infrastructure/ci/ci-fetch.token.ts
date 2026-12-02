/** The `fetch` used by the provider adapters; replaceable in tests. */
export const CI_FETCH = Symbol('CI_FETCH');

export type CiFetch = typeof fetch;
